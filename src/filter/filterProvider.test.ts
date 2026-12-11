import { ProductJira } from 'src/atlclients/authInfo';
import * as vscode from 'vscode';

import { Container } from '../container';
import { AssigneeFilterProvider } from './assignee/assigneeFilterProvider';
import { FavoriteFilterProvider } from './favorite/favoriteFilterProvider';
import { FilterProvider } from './filterProvider';
import { ProjectFilterProvider } from './project/projectFilterProvider';

jest.mock('../container', () => ({
    Container: {
        assignedWorkItemsView: { isFiltered: jest.fn(), clearFilter: jest.fn() },
    },
}));
jest.mock('./assignee/assigneeFilterProvider', () => ({
    AssigneeFilterProvider: { create: jest.fn(), persistentSelectedItems: [], previousSelectedItems: [] },
}));
jest.mock('./project/projectFilterProvider', () => ({
    ProjectFilterProvider: { create: jest.fn(), persistentSelectedItems: [], previousSelectedItems: [] },
}));
jest.mock('./favorite/favoriteFilterProvider', () => ({
    FavoriteFilterProvider: {
        getAvailableSites: jest.fn(),
        loadFavoriteFiltersFromAllSites: jest.fn(),
        applyFavoriteFilter: jest.fn(),
    },
}));

const site = { id: 's1', name: 'ATM Jira', product: ProductJira } as any;
const favorite = { site, filter: { id: '32521', name: 'My assigned defects', jql: 'project = NAVCCM' } as any };

describe('FilterProvider', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (Container.assignedWorkItemsView.isFiltered as jest.Mock).mockReturnValue(false);
    });

    it('offers Clear filter only while a filter is active', () => {
        expect(FilterProvider.getFilterItems().map((i) => i.filterId)).toEqual(['filter:assignee', 'filter:project']);

        (Container.assignedWorkItemsView.isFiltered as jest.Mock).mockReturnValue(true);
        expect(FilterProvider.getFilterItems().map((i) => i.filterId)).toContain('filter:clear');
    });

    it('lists favorite filters under a separator, with the site name only for multiple sites', () => {
        const single = FilterProvider.getFavoriteFilterItems([favorite], false);
        expect(single[0].kind).toBe(vscode.QuickPickItemKind.Separator);
        expect(single[1].label).toContain('My assigned defects');
        expect(single[1].detail).toBe('project = NAVCCM');
        expect(single[1].description).toBeUndefined();

        expect(FilterProvider.getFavoriteFilterItems([favorite], true)[1].description).toBe('ATM Jira');
    });

    it('applies a favorite filter when one is chosen', () => {
        const [, item] = FilterProvider.getFavoriteFilterItems([favorite], false);
        FilterProvider.handleFilterSelection(item);
        expect(FavoriteFilterProvider.applyFavoriteFilter).toHaveBeenCalledWith(favorite);
    });

    it('still routes assignee and project filters', () => {
        FilterProvider.handleFilterSelection({ label: '', filterId: 'filter:assignee' });
        FilterProvider.handleFilterSelection({ label: '', filterId: 'filter:project' });
        expect(AssigneeFilterProvider.create).toHaveBeenCalled();
        expect(ProjectFilterProvider.create).toHaveBeenCalled();
    });

    it('clears all filters and returns to the default list', () => {
        AssigneeFilterProvider.previousSelectedItems = [{ label: 'x' } as any];
        ProjectFilterProvider.previousSelectedItems = [{ label: 'y' } as any];

        FilterProvider.handleFilterSelection({ label: '', filterId: 'filter:clear' });

        expect(AssigneeFilterProvider.previousSelectedItems).toEqual([]);
        expect(ProjectFilterProvider.previousSelectedItems).toEqual([]);
        expect(Container.assignedWorkItemsView.clearFilter).toHaveBeenCalled();
    });

    it('adds favorite filters to the open menu once they load', async () => {
        const quickPick: any = {
            items: [],
            show: jest.fn(),
            onDidHide: jest.fn(),
            onDidAccept: jest.fn(),
        };
        jest.spyOn(vscode.window, 'createQuickPick').mockReturnValue(quickPick);
        (FavoriteFilterProvider.getAvailableSites as jest.Mock).mockReturnValue([site]);
        (FavoriteFilterProvider.loadFavoriteFiltersFromAllSites as jest.Mock).mockResolvedValue([
            { site, favorites: [favorite], totalReturned: 1 },
        ]);

        FilterProvider.createFilterQuickPick();
        expect(quickPick.busy).toBe(true);
        await new Promise((r) => setTimeout(r, 0));

        expect(quickPick.items.map((i: any) => i.filterId)).toEqual([
            'filter:assignee',
            'filter:project',
            'separator:favorite',
            'filter:favorite:s1:32521',
        ]);
        expect(quickPick.busy).toBe(false);
    });

    it('explains in the menu when a site has no favorites or fails to load them', () => {
        const other = { id: 's2', name: 'Other Jira', product: ProductJira } as any;
        const third = { id: 's3', name: 'Third Jira', product: ProductJira } as any;
        const items = FilterProvider.getFavoriteSectionItems([
            { site, favorites: [], totalReturned: 0 },
            { site: other, favorites: [], error: 'Request failed with status code 401' },
            { site: third, favorites: [favorite] },
        ]);

        expect(items.map((i) => i.filterId)).toEqual([
            'separator:favorite',
            'filter:favorite:s1:32521',
            'info:favorite-empty',
            'info:favorite-error',
        ]);
        expect(items[2].label).toContain('ATM Jira');
        expect(items[3].detail).toBe('Request failed with status code 401');
        expect(items[1].description).toBe('ATM Jira');
    });
});
