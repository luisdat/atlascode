import { DetailedSiteInfo, ProductJira } from 'src/atlclients/authInfo';
import * as vscode from 'vscode';

import { Container } from '../../container';
import { JiraIssueService } from '../JiraIssueService';
import { FavoriteFilterProvider, MAX_FAVORITE_FILTER_ISSUES } from './favoriteFilterProvider';

jest.mock('../../container', () => ({
    Container: {
        siteManager: { getSitesAvailable: jest.fn() },
        clientManager: { jiraClient: jest.fn() },
        assignedWorkItemsView: { setFilteredIssues: jest.fn(), setFilterLoading: jest.fn(), focus: jest.fn() },
    },
}));

jest.mock('../../logger', () => ({ Logger: { error: jest.fn(), debug: jest.fn() } }));
jest.mock('../JiraIssueService');

const createMockSite = (id: string, host: string, isCloud: boolean): DetailedSiteInfo => ({
    id,
    host,
    name: `Site ${id}`,
    avatarUrl: '',
    baseLinkUrl: `https://${host}`,
    baseApiUrl: `https://${host}/rest/api/2`,
    isCloud,
    credentialId: `cred-${id}`,
    userId: `user-${id}`,
    product: ProductJira,
});

const createFilter = (id: string, name: string, jql: string) =>
    ({ id, name, jql, description: '', owner: {}, viewUrl: '', searchUrl: '', favorite: true }) as any;

describe('FavoriteFilterProvider', () => {
    const dcSite = createMockSite('dc', 'jira.example.com', false);
    const cloudSite = createMockSite('cloud', 'example.atlassian.net', true);

    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('getFavoriteFiltersFromAllSites', () => {
        it('collects favorite filters from every site, sorted by name per site', async () => {
            const clients: Record<string, any> = {
                dc: {
                    getFavoriteFilters: jest
                        .fn()
                        .mockResolvedValue([
                            createFilter('2', 'my incidencias por hacer', 'assignee = currentUser()'),
                            createFilter('1', 'My assigned defects', 'project = NAVCCM'),
                        ]),
                },
                cloud: {
                    getFavoriteFilters: jest
                        .fn()
                        .mockResolvedValue([createFilter('9', 'Cloud filter', 'order by key')]),
                },
            };
            (Container.clientManager.jiraClient as jest.Mock).mockImplementation((site: DetailedSiteInfo) =>
                Promise.resolve(clients[site.id]),
            );

            const result = await FavoriteFilterProvider.getFavoriteFiltersFromAllSites([dcSite, cloudSite]);

            expect(result.map((f) => [f.site.id, f.filter.name])).toEqual([
                ['dc', 'My assigned defects'],
                ['dc', 'my incidencias por hacer'],
                ['cloud', 'Cloud filter'],
            ]);
        });

        it('skips a site whose request fails and filters without JQL', async () => {
            (Container.clientManager.jiraClient as jest.Mock).mockImplementation((site: DetailedSiteInfo) =>
                site.id === 'dc'
                    ? Promise.resolve({ getFavoriteFilters: jest.fn().mockRejectedValue(new Error('403')) })
                    : Promise.resolve({
                          getFavoriteFilters: jest
                              .fn()
                              .mockResolvedValue([
                                  createFilter('1', 'Good', 'project = A'),
                                  createFilter('2', 'NoJql', ''),
                              ]),
                      }),
            );

            const result = await FavoriteFilterProvider.getFavoriteFiltersFromAllSites([dcSite, cloudSite]);

            expect(result.map((f) => f.filter.name)).toEqual(['Good']);
        });
    });

    describe('loadFavoriteFiltersFromSite', () => {
        it('reads the raw filter/favourite answer and reports a non-array answer as an error', async () => {
            const getFromJira = jest.fn().mockResolvedValue('<html>login</html>');
            (Container.clientManager.jiraClient as jest.Mock).mockResolvedValue({ getFromJira });

            const result = await FavoriteFilterProvider.loadFavoriteFiltersFromSite(dcSite);

            expect(getFromJira).toHaveBeenCalledWith('filter/favourite');
            expect(result.favorites).toEqual([]);
            expect(result.error).toContain('<html>login</html>');
        });

        it('returns the filters from the raw answer', async () => {
            const getFromJira = jest.fn().mockResolvedValue([createFilter('1', 'My assigned defects', 'project = X')]);
            (Container.clientManager.jiraClient as jest.Mock).mockResolvedValue({ getFromJira });

            const result = await FavoriteFilterProvider.loadFavoriteFiltersFromSite(dcSite);

            expect(result.error).toBeUndefined();
            expect(result.totalReturned).toBe(1);
            expect(result.favorites.map((f) => f.filter.name)).toEqual(['My assigned defects']);
        });

        it('keeps the error message when the request fails', async () => {
            (Container.clientManager.jiraClient as jest.Mock).mockRejectedValue(new Error('Site previously failed'));

            const result = await FavoriteFilterProvider.loadFavoriteFiltersFromSite(dcSite);

            expect(result.error).toBe('Site previously failed');
        });
    });

    describe('applyFavoriteFilter', () => {
        const favorite = { site: dcSite, filter: createFilter('1', 'My assigned defects', 'project = NAVCCM') };

        it("runs the filter's JQL on its site and shows the results with the filter name", async () => {
            const issue = { key: 'NAVCCM-1', summary: 's' } as any;
            (JiraIssueService.searchIssuesByJqlWithWarnings as jest.Mock).mockResolvedValue({
                issues: [issue],
                warnings: [],
            });

            await FavoriteFilterProvider.applyFavoriteFilter(favorite);

            expect(JiraIssueService.searchIssuesByJqlWithWarnings).toHaveBeenCalledWith(
                dcSite,
                'project = NAVCCM',
                MAX_FAVORITE_FILTER_ISSUES,
            );
            expect(Container.assignedWorkItemsView.setFilterLoading).toHaveBeenCalledWith(0, 'My assigned defects');
            expect(Container.assignedWorkItemsView.setFilteredIssues).toHaveBeenLastCalledWith(
                [{ ...issue, source: { id: 'filtered-favorite' }, children: [] }],
                0,
                'My assigned defects',
            );
            expect(Container.assignedWorkItemsView.focus).toHaveBeenCalled();
        });

        it("warns with the JQL and Jira's warnings when the filter returns nothing", async () => {
            (JiraIssueService.searchIssuesByJqlWithWarnings as jest.Mock).mockResolvedValue({
                issues: [],
                warnings: ["The value 'X' does not exist for the field 'project'."],
            });
            const warnSpy = jest.spyOn(vscode.window, 'showWarningMessage');

            await FavoriteFilterProvider.applyFavoriteFilter(favorite);

            expect(Container.assignedWorkItemsView.setFilteredIssues).toHaveBeenLastCalledWith(
                [],
                0,
                'My assigned defects',
            );
            expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('project = NAVCCM'));
            expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("The value 'X' does not exist"));
        });

        it('goes back to the default list and shows an error when the search fails', async () => {
            (JiraIssueService.searchIssuesByJqlWithWarnings as jest.Mock).mockRejectedValue(new Error('Bad JQL'));
            const errorSpy = jest.spyOn(vscode.window, 'showErrorMessage');

            await FavoriteFilterProvider.applyFavoriteFilter(favorite);

            expect(Container.assignedWorkItemsView.setFilteredIssues).toHaveBeenLastCalledWith(null);
            expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Bad JQL'));
        });
    });
});
