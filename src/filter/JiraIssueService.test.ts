import { DetailedSiteInfo, ProductJira } from 'src/atlclients/authInfo';

import { Container } from '../container';
import { JiraIssueService } from './JiraIssueService';

jest.mock('../container', () => ({
    Container: {
        clientManager: { jiraClient: jest.fn() },
        jiraSettingsManager: {
            getEpicFieldsForSite: jest.fn(),
            getMinimalIssueFieldIdsForSite: jest.fn(),
        },
    },
}));

const site: DetailedSiteInfo = {
    id: 'dc',
    host: 'jira.example.com',
    name: 'Jira DC',
    avatarUrl: '',
    baseLinkUrl: 'https://jira.example.com',
    baseApiUrl: 'https://jira.example.com/rest/api/2',
    isCloud: false,
    credentialId: 'cred',
    userId: 'user',
    product: ProductJira,
};

const epicFieldInfo = {
    epicName: { id: 'customfield_1', name: 'Epic Name', cfid: 1 },
    epicLink: { id: 'customfield_2', name: 'Epic Link', cfid: 2 },
    epicsEnabled: true,
};

const issueJson = (key: string) => ({
    key,
    id: key,
    self: '',
    fields: {
        summary: key,
        status: { name: 'Open', iconUrl: '', statusCategory: { key: 'new' } },
        priority: { name: 'Major', iconUrl: '' },
        issuetype: { name: 'Defect', iconUrl: 'https://jira.example.com/icon.png', description: '' },
    },
});

describe('JiraIssueService.searchIssuesByJqlWithWarnings', () => {
    let search: jest.Mock;

    beforeEach(() => {
        search = jest.fn();
        (Container.clientManager.jiraClient as jest.Mock).mockResolvedValue({ searchForIssuesUsingJqlGet: search });
        (Container.jiraSettingsManager.getEpicFieldsForSite as jest.Mock).mockResolvedValue(epicFieldInfo);
        (Container.jiraSettingsManager.getMinimalIssueFieldIdsForSite as jest.Mock).mockReturnValue(['summary']);
    });

    it('returns the issues and the warnings Jira sent', async () => {
        search.mockResolvedValue({
            startAt: 0,
            total: 1,
            issues: [issueJson('NAVCCM-1')],
            warningMessages: ['ignored value'],
        });

        const result = await JiraIssueService.searchIssuesByJqlWithWarnings(site, 'project = NAVCCM');

        expect(result.issues.map((i) => i.key)).toEqual(['NAVCCM-1']);
        expect(result.warnings).toEqual(['ignored value']);
    });

    it('throws when Jira answers with something that is not a search result', async () => {
        search.mockResolvedValue('<html>login</html>');

        await expect(JiraIssueService.searchIssuesByJqlWithWarnings(site, 'project = NAVCCM')).rejects.toThrow(
            'unexpected answer from Jira search on jira.example.com: <html>login</html>',
        );
    });
});
