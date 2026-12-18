import { MinimalIssue, readSearchResults } from '@atlassian-pi/jira-pi-common-models';
import { DetailedSiteInfo } from 'src/atlclients/authInfo';
import { Container } from 'src/container';
import { attachAssigneesToIssues, collectAssigneesFromResponse } from 'src/jira/issueAssigneeUtils';

import { QuickPickUser } from './assignee/QuickPickUtils';
import { QuickPickProject } from './project/QuickPickUtils';

export interface IssueFilterParams {
    users?: readonly QuickPickUser[];
    hasCurrentUser?: boolean;
    projects?: readonly QuickPickProject[];
}

export interface JqlSearchResult {
    issues: MinimalIssue<DetailedSiteInfo>[];
    warnings: string[];
}

export class JiraIssueService {
    static async getIssuesFromAllSites(
        sites: DetailedSiteInfo[],
        filterParams: IssueFilterParams,
    ): Promise<MinimalIssue<DetailedSiteInfo>[]> {
        const issuesPromises = sites.map((site) => this.fetchIssues(site, filterParams));
        const issues = await Promise.all(issuesPromises);
        return this.getUniqueIssues(issues.flat());
    }

    private static getUniqueIssues(issues: MinimalIssue<DetailedSiteInfo>[]): MinimalIssue<DetailedSiteInfo>[] {
        const uniqueIssues = new Map<string, MinimalIssue<DetailedSiteInfo>>();
        for (const issue of issues) {
            if (issue.key) {
                uniqueIssues.set(issue.key, issue);
            }
        }
        return Array.from(uniqueIssues.values());
    }

    private static async fetchIssues(
        site: DetailedSiteInfo,
        filterParams: IssueFilterParams,
    ): Promise<MinimalIssue<DetailedSiteInfo>[]> {
        try {
            return await this.getIssuesFromSite(site, filterParams);
        } catch (err) {
            console.error(`Failed to fetch issues from ${site.host}:`, err);
            return [];
        }
    }

    private static buildAssigneeJQLConditions(users?: readonly QuickPickUser[], hasCurrentUser?: boolean): string[] {
        const conditions: string[] = [];

        if (users && users.length > 0) {
            const userAccountIds = users.map((u) => u.user?.accountId).filter((id): id is string => id !== null);
            if (userAccountIds.length > 0) {
                conditions.push(`assignee in (${userAccountIds.map((id) => `"${id}"`).join(', ')})`);
            }
        }

        if (hasCurrentUser) {
            conditions.push('assignee = currentUser()');
        }

        return conditions;
    }

    private static buildProjectJQLCondition(projects?: readonly QuickPickProject[]): string {
        if (!projects || projects.length === 0) {
            return '';
        }

        const projectKeys = projects.map((p) => p.project?.key).filter((key): key is string => key !== null);
        if (projectKeys.length === 0) {
            return '';
        }

        return `project in (${projectKeys.map((key) => `"${key}"`).join(', ')})`;
    }

    static async getIssuesFromSite(
        site: DetailedSiteInfo,
        filterParams: IssueFilterParams,
    ): Promise<MinimalIssue<DetailedSiteInfo>[]> {
        try {
            const assigneeConditions = this.buildAssigneeJQLConditions(filterParams.users, filterParams.hasCurrentUser);
            const projectCondition = this.buildProjectJQLCondition(filterParams.projects);

            if (assigneeConditions.length === 0 && !projectCondition) {
                return [];
            }

            const allConditions: string[] = [];

            if (assigneeConditions.length > 0) {
                allConditions.push(`(${assigneeConditions.join(' OR ')})`);
            }

            if (projectCondition) {
                allConditions.push(projectCondition);
            }

            const jql = `${allConditions.join(' AND ')} AND StatusCategory != Done ORDER BY updated DESC`;

            return await this.searchIssuesByJql(site, jql);
        } catch (siteError) {
            console.error(`Error fetching issues from site ${site.name}: ${siteError}`);
            return [];
        }
    }

    /**
     * Runs a JQL query on one site and returns every matching issue (following pagination),
     * with assignee details attached. Stops after `maxIssues` issues when given.
     * Errors are thrown to the caller.
     */
    static async searchIssuesByJql(
        site: DetailedSiteInfo,
        jql: string,
        maxIssues?: number,
    ): Promise<MinimalIssue<DetailedSiteInfo>[]> {
        return (await this.searchIssuesByJqlWithWarnings(site, jql, maxIssues)).issues;
    }

    /**
     * Like `searchIssuesByJql`, but also returns the `warningMessages` Jira sent with the results
     * (for example a JQL value it ignored), so a caller can explain an unexpectedly empty result.
     * Throws when Jira's answer is not a search result at all (such as an HTML page from a proxy).
     */
    static async searchIssuesByJqlWithWarnings(
        site: DetailedSiteInfo,
        jql: string,
        maxIssues?: number,
    ): Promise<JqlSearchResult> {
        const client = await Container.clientManager.jiraClient(site);
        const epicFieldInfo = await Container.jiraSettingsManager.getEpicFieldsForSite(site);
        const fields = Container.jiraSettingsManager.getMinimalIssueFieldIdsForSite(epicFieldInfo);

        const allIssues: MinimalIssue<DetailedSiteInfo>[] = [];
        const warnings = new Set<string>();
        const assigneeMap = new Map<string, any>();
        const MAX_RESULTS = 100;
        let startAt = 0;
        let isLast = false;

        do {
            const response = await client.searchForIssuesUsingJqlGet(jql, fields, MAX_RESULTS, startAt);
            if (!response || typeof response !== 'object' || !Array.isArray((response as any).issues)) {
                const preview = typeof response === 'string' ? response : JSON.stringify(response);
                throw new Error(`unexpected answer from Jira search on ${site.host}: ${preview?.slice(0, 200)}`);
            }
            for (const warning of (response as any).warningMessages ?? []) {
                warnings.add(String(warning));
            }

            const searchResults = await readSearchResults(response, site, epicFieldInfo);

            collectAssigneesFromResponse(response, assigneeMap);
            allIssues.push(...searchResults.issues);

            const issuesCount = searchResults.issues.length;
            startAt += issuesCount;

            isLast = (response as any)?.isLast ?? (issuesCount === 0 || issuesCount < MAX_RESULTS);
            if (maxIssues !== undefined && allIssues.length >= maxIssues) {
                allIssues.splice(maxIssues);
                isLast = true;
            }
        } while (!isLast);

        return { issues: attachAssigneesToIssues(allIssues, assigneeMap), warnings: [...warnings] };
    }
}
