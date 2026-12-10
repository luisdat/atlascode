import { commands, QuickPick, QuickPickItem, QuickPickItemKind, window } from 'vscode';

import { Commands } from '../constants';
import { Container } from '../container';
import { AssigneeFilterProvider } from './assignee/assigneeFilterProvider';
import { FavoriteFilter, FavoriteFilterProvider, FavoriteFiltersLoadResult } from './favorite/favoriteFilterProvider';
import { ProjectFilterProvider } from './project/projectFilterProvider';

export interface FilterQuickPickItem extends QuickPickItem {
    filterId: string;
    favorite?: FavoriteFilter;
}

export class FilterProvider {
    public static createFilterQuickPick(): void {
        const quickPick = window.createQuickPick<FilterQuickPickItem>();
        quickPick.title = 'Filter Jira Issues';
        quickPick.placeholder = 'Select a filter option';
        quickPick.matchOnDescription = true;
        quickPick.matchOnDetail = true;

        quickPick.items = this.getFilterItems();

        quickPick.show();

        let hidden = false;
        quickPick.onDidHide(() => {
            hidden = true;
            quickPick.dispose();
        });

        quickPick.onDidAccept(() => this.handleAccept(quickPick));

        // Favorite filters come from the Jira server, so add them once they have loaded
        // instead of delaying the whole menu.
        const sites = FavoriteFilterProvider.getAvailableSites();
        if (sites.length > 0) {
            quickPick.busy = true;
            FavoriteFilterProvider.loadFavoriteFiltersFromAllSites(sites)
                .then((results) => {
                    if (!hidden) {
                        quickPick.items = [...quickPick.items, ...this.getFavoriteSectionItems(results)];
                    }
                })
                .finally(() => {
                    if (!hidden) {
                        quickPick.busy = false;
                    }
                });
        }
    }

    /** The "Favorite filters" section: one item per favorite, plus a note for each site that had none or failed. */
    static getFavoriteSectionItems(results: FavoriteFiltersLoadResult[]): FilterQuickPickItem[] {
        const showSiteName = results.length > 1;
        const favorites = results.flatMap((result) => result.favorites);
        const items = this.getFavoriteFilterItems(favorites, showSiteName);

        for (const result of results) {
            if (result.error) {
                items.push({
                    label: `$(warning) Couldn't load favorite filters from ${result.site.name}`,
                    detail: result.error,
                    filterId: 'info:favorite-error',
                });
            } else if (result.favorites.length === 0) {
                items.push({
                    label: `$(info) No favorite filters on ${result.site.name}`,
                    detail: result.totalReturned
                        ? `Jira returned ${result.totalReturned} favorite filter(s), but none had JQL`
                        : 'Star a filter in Jira to see it here',
                    filterId: 'info:favorite-empty',
                });
            }
        }

        return items;
    }

    static getFilterItems(): FilterQuickPickItem[] {
        const items: FilterQuickPickItem[] = [
            {
                label: 'Filter by Assignee',
                detail: 'Show issues assigned to specific people',
                filterId: 'filter:assignee',
            },
            {
                label: 'Filter by Project',
                detail: 'Show issues from specific projects',
                filterId: 'filter:project',
            },
        ];

        if (Container.assignedWorkItemsView?.isFiltered()) {
            items.push({
                label: '$(clear-all) Clear filter',
                detail: 'Go back to the default work items list',
                filterId: 'filter:clear',
            });
        }

        return items;
    }

    static getFavoriteFilterItems(favorites: FavoriteFilter[], showSiteName: boolean): FilterQuickPickItem[] {
        return [
            { label: 'Favorite filters', kind: QuickPickItemKind.Separator, filterId: 'separator:favorite' },
            ...favorites.map(
                (favorite): FilterQuickPickItem => ({
                    label: `$(star-full) ${favorite.filter.name}`,
                    description: showSiteName ? favorite.site.name : undefined,
                    detail: favorite.filter.jql,
                    filterId: `filter:favorite:${favorite.site.id}:${favorite.filter.id}`,
                    favorite,
                }),
            ),
        ];
    }

    private static handleAccept(quickPick: QuickPick<FilterQuickPickItem>) {
        const selected = quickPick.selectedItems[0];
        if (selected) {
            quickPick.hide();
            this.handleFilterSelection(selected);
        }
    }

    static handleFilterSelection(item: FilterQuickPickItem) {
        if (item.favorite) {
            FavoriteFilterProvider.applyFavoriteFilter(item.favorite);
            return;
        }

        switch (item.filterId) {
            case 'filter:assignee':
                AssigneeFilterProvider.create();
                break;
            case 'filter:project':
                ProjectFilterProvider.create();
                break;
            case 'filter:clear':
                this.clearFilters();
                break;
            case 'info:favorite-error':
            case 'info:favorite-empty':
                break;
            default:
                console.warn(`Unknown filter type: ${item.filterId}`);
        }
    }

    static clearFilters() {
        AssigneeFilterProvider.persistentSelectedItems = [];
        AssigneeFilterProvider.previousSelectedItems = [];
        ProjectFilterProvider.persistentSelectedItems = [];
        ProjectFilterProvider.previousSelectedItems = [];
        Container.assignedWorkItemsView.clearFilter();
        commands.executeCommand(Commands.RefreshAssignedWorkItemsExplorer);
    }
}
