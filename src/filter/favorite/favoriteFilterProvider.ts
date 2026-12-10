import { Filter } from '@atlassian-pi/jira-pi-common-models';
import { commands, window } from 'vscode';

import { DetailedSiteInfo, ProductJira } from '../../atlclients/authInfo';
import { Commands } from '../../constants';
import { Container } from '../../container';
import { Logger } from '../../logger';
import { TreeViewIssue } from '../../views/jira/treeViews/utils';
import { JiraIssueService } from '../JiraIssueService';

export interface FavoriteFilter {
    site: DetailedSiteInfo;
    filter: Filter;
}

/** Upper bound on how many issues a favorite filter loads into the tree. */
export const MAX_FAVORITE_FILTER_ISSUES = 500;

/**
 * Favorite ("starred") Jira filters, as shown in Jira's "Favorite filters" list.
 * Uses `GET /rest/api/{2|3}/filter/favourite`, which exists on both Jira Cloud and Jira Server/Data Center.
 */
export class FavoriteFilterProvider {
    static async getFavoriteFiltersFromAllSites(sites: DetailedSiteInfo[]): Promise<FavoriteFilter[]> {
        const perSite = await Promise.all(sites.map((site) => this.getFavoriteFiltersFromSite(site)));
        return perSite.flat();
    }

    static async getFavoriteFiltersFromSite(site: DetailedSiteInfo): Promise<FavoriteFilter[]> {
        try {
            const client = await Container.clientManager.jiraClient(site);
            const filters = await client.getFavoriteFilters();
            return (filters ?? [])
                .filter((filter) => !!filter?.jql)
                .map((filter) => ({ site, filter }))
                .sort((a, b) => a.filter.name.localeCompare(b.filter.name));
        } catch (err) {
            Logger.error(err as Error, `Failed to fetch favorite filters from ${site.host}`);
            return [];
        }
    }

    /** Shows the issues returned by the favorite filter's JQL in the Jira Work Items tree. */
    static async applyFavoriteFilter(favorite: FavoriteFilter): Promise<void> {
        const { site, filter } = favorite;
        const label = filter.name;

        Container.assignedWorkItemsView.setFilteredIssues([], 0, label);
        commands.executeCommand(Commands.RefreshAssignedWorkItemsExplorer);
        Container.assignedWorkItemsView.focus();

        try {
            const issues = await JiraIssueService.searchIssuesByJql(site, filter.jql, MAX_FAVORITE_FILTER_ISSUES);

            const treeViewIssues: TreeViewIssue[] = issues.map((issue) => ({
                ...issue,
                source: { id: 'filtered-favorite' },
                children: [],
            }));

            Container.assignedWorkItemsView.setFilteredIssues(treeViewIssues, 0, label);
            commands.executeCommand(Commands.RefreshAssignedWorkItemsExplorer);

            if (issues.length >= MAX_FAVORITE_FILTER_ISSUES) {
                window.showInformationMessage(
                    `Filter "${label}" returned more than ${MAX_FAVORITE_FILTER_ISSUES} work items; only the first ${MAX_FAVORITE_FILTER_ISSUES} are shown.`,
                );
            }
        } catch (error) {
            Container.assignedWorkItemsView.setFilteredIssues(null);
            commands.executeCommand(Commands.RefreshAssignedWorkItemsExplorer);
            window.showErrorMessage(
                `Failed to run filter "${label}": ${error instanceof Error ? error.message : 'Unknown error'}`,
            );
        }
    }

    static getAvailableSites(): DetailedSiteInfo[] {
        return Container.siteManager.getSitesAvailable(ProductJira);
    }
}
