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

export interface FavoriteFiltersLoadResult {
    site: DetailedSiteInfo;
    favorites: FavoriteFilter[];
    /** How many filters Jira returned, before dropping ones without JQL. */
    totalReturned?: number;
    error?: string;
}

/** Upper bound on how many issues a favorite filter loads into the tree. */
export const MAX_FAVORITE_FILTER_ISSUES = 500;

/**
 * Favorite ("starred") Jira filters, as shown in Jira's "Favorite filters" list.
 * Uses `GET /rest/api/{2|3}/filter/favourite`, which exists on both Jira Cloud and Jira Server/Data Center.
 */
export class FavoriteFilterProvider {
    static async getFavoriteFiltersFromAllSites(sites: DetailedSiteInfo[]): Promise<FavoriteFilter[]> {
        const results = await this.loadFavoriteFiltersFromAllSites(sites);
        return results.flatMap((result) => result.favorites);
    }

    /** Loads favorites from every site, keeping per-site errors so the menu can explain an empty list. */
    static loadFavoriteFiltersFromAllSites(sites: DetailedSiteInfo[]): Promise<FavoriteFiltersLoadResult[]> {
        return Promise.all(sites.map((site) => this.loadFavoriteFiltersFromSite(site)));
    }

    static async getFavoriteFiltersFromSite(site: DetailedSiteInfo): Promise<FavoriteFilter[]> {
        return (await this.loadFavoriteFiltersFromSite(site)).favorites;
    }

    static async loadFavoriteFiltersFromSite(site: DetailedSiteInfo): Promise<FavoriteFiltersLoadResult> {
        try {
            const client = await Container.clientManager.jiraClient(site);
            // getFavoriteFilters() turns any non-array answer into [], which hides problems such as an
            // HTML login page from a proxy. Read the raw answer so that case can be reported.
            const raw: unknown =
                typeof (client as any).getFromJira === 'function'
                    ? await (client as any).getFromJira('filter/favourite')
                    : await client.getFavoriteFilters();

            if (!Array.isArray(raw)) {
                const preview = typeof raw === 'string' ? raw.slice(0, 120) : JSON.stringify(raw)?.slice(0, 120);
                const message = `unexpected answer from ${site.host}/rest/api/.../filter/favourite: ${preview}`;
                Logger.error(new Error(message), `Failed to fetch favorite filters from ${site.host}`);
                return { site, favorites: [], error: message };
            }

            const favorites = (raw as Filter[])
                .filter((filter) => !!filter && typeof filter.jql === 'string' && filter.jql.trim() !== '')
                .map((filter) => ({ site, filter }))
                .sort((a, b) => a.filter.name.localeCompare(b.filter.name));
            return { site, favorites, totalReturned: raw.length };
        } catch (err) {
            Logger.error(err as Error, `Failed to fetch favorite filters from ${site.host}`);
            return { site, favorites: [], error: err instanceof Error ? err.message : String(err) };
        }
    }

    /** Shows the issues returned by the favorite filter's JQL in the Jira Work Items tree. */
    static async applyFavoriteFilter(favorite: FavoriteFilter): Promise<void> {
        const { site, filter } = favorite;
        const label = filter.name;

        Container.assignedWorkItemsView.setFilterLoading(0, label);
        commands.executeCommand(Commands.RefreshAssignedWorkItemsExplorer);
        Container.assignedWorkItemsView.focus();

        try {
            Logger.debug(`Running favorite filter "${label}" (id ${filter.id}) on ${site.host}: ${filter.jql}`);
            const { issues, warnings } = await JiraIssueService.searchIssuesByJqlWithWarnings(
                site,
                filter.jql,
                MAX_FAVORITE_FILTER_ISSUES,
            );
            Logger.debug(`Favorite filter "${label}" returned ${issues.length} work item(s)`);

            const treeViewIssues: TreeViewIssue[] = issues.map((issue) => ({
                ...issue,
                source: { id: 'filtered-favorite' },
                children: [],
            }));

            Container.assignedWorkItemsView.setFilteredIssues(treeViewIssues, 0, label);
            commands.executeCommand(Commands.RefreshAssignedWorkItemsExplorer);

            if (issues.length === 0) {
                const why = warnings.length > 0 ? ` Jira said: ${warnings.join(' ')}` : '';
                window.showWarningMessage(
                    `Filter "${label}" returned no work items on ${site.name}. JQL: ${filter.jql}.${why}`,
                );
            } else if (issues.length >= MAX_FAVORITE_FILTER_ISSUES) {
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
