import { UIType, ValueType } from '@atlassian-pi/jira-pi-meta-models';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { DetailedSiteInfo, Product } from 'src/atlclients/authInfo';
import { disableConsole } from 'testsutil';

import { MissingScopesBannerProps } from '../common/missing-scopes-banner/MissingScopesBanner';
import CreateIssuePage from './CreateIssuePage';

// Mock all the dependencies
jest.mock('@atlaskit/button', () => ({
    __esModule: true,
    default: ({ children, ...props }: any) => <button {...props}>{children}</button>,
}));

jest.mock('@atlaskit/button/loading-button', () => ({
    __esModule: true,
    default: ({ children, ...props }: any) => <button {...props}>{children}</button>,
}));

jest.mock('@atlaskit/form', () => ({
    __esModule: true,
    default: ({ children, ...props }: any) => (
        <form {...props}>{typeof children === 'function' ? children({ formProps: {} }) : children}</form>
    ),
    Field: ({ children, label, ...props }: any) => (
        <div data-testid="form-field" {...props}>
            {label}
            {typeof children === 'function' ? children({ fieldProps: {} }) : children}
        </div>
    ),
    FormHeader: ({ children, title }: any) => (
        <div data-testid="form-header">
            {title}
            {children}
        </div>
    ),
    FormFooter: ({ children }: any) => <div data-testid="form-footer">{children}</div>,
    ErrorMessage: ({ children }: any) => <div>{children}</div>,
    RequiredAsterisk: () => <span>*</span>,
}));

jest.mock('@atlaskit/page', () => ({
    __esModule: true,
    default: ({ children }: any) => <div data-testid="page">{children}</div>,
}));

jest.mock('@atlaskit/select', () => ({
    __esModule: true,
    default: (props: any) => <div data-testid="select">{props.value?.name || 'Select'}</div>,
    components: {
        Option: ({ children, ...props }: any) => <div {...props}>{children}</div>,
        SingleValue: ({ children, ...props }: any) => <div {...props}>{children}</div>,
    },
}));

jest.mock('@atlaskit/spinner', () => ({
    __esModule: true,
    default: () => <div data-testid="spinner">Loading...</div>,
}));

jest.mock('../../ErrorBanner', () => ({
    __esModule: true,
    default: ({ errorDetails }: any) => <div data-testid="error-banner">Error: {errorDetails}</div>,
}));

jest.mock('../../AtlLoader', () => ({
    AtlLoader: () => <div data-testid="loader">Loading...</div>,
}));

jest.mock('../../Offline', () => ({
    __esModule: true,
    default: () => <div data-testid="offline">Offline</div>,
}));

jest.mock('../../pmfBanner', () => ({
    __esModule: true,
    default: () => <div data-testid="pmf-banner">PMF Banner</div>,
}));

jest.mock('../common/missing-scopes-banner/MissingScopesBanner', () => ({
    __esModule: true,
    MissingScopesBanner: ({ onDismiss, onOpen }: MissingScopesBannerProps) => (
        <div data-testid="missing-scopes-banner">
            Missing Scopes Banner
            <button data-testid="missing-scopes-dismiss" onClick={onDismiss}>
                Dismiss
            </button>
            <button data-testid="missing-scopes-open" onClick={onOpen}>
                Open
            </button>
        </div>
    ),
}));

jest.mock('../../../../react/atlascode/common/ErrorBoundary', () => ({
    AtlascodeErrorBoundary: ({ children }: any) => <div data-testid="error-boundary">{children}</div>,
}));

jest.mock('./Panel', () => ({
    Panel: ({ children, header }: any) => (
        <div data-testid="panel">
            {header}
            {children}
        </div>
    ),
}));

const mockSiteDetails: DetailedSiteInfo = {
    userId: 'user-123',
    id: 'site-1',
    name: 'Test Site',
    avatarUrl: '',
    baseLinkUrl: 'https://test.atlassian.net',
    baseApiUrl: 'https://test.atlassian.net/rest/api',
    isCloud: true,
    credentialId: 'cred-1',
    host: 'test.atlassian.net',
    product: {
        name: 'JIRA',
        key: 'jira',
    } as Product,
};

describe('CreateIssuePage', () => {
    beforeAll(() => {
        disableConsole('warn', 'error');

        // Mock acquireVsCodeApi
        (global as any).acquireVsCodeApi = jest.fn(() => ({
            postMessage: jest.fn(),
            setState: jest.fn(),
            getState: jest.fn(() => ({})),
        }));
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('Advanced field overrides', () => {
        it('moves fields into or out of Advanced Options by key or name', () => {
            const component = new CreateIssuePage({});

            component.updateInternals({
                fields: {
                    summary: {
                        key: 'summary',
                        name: 'Summary',
                        required: true,
                        uiType: UIType.Input,
                        displayOrder: 1,
                        valueType: ValueType.String,
                        advanced: false,
                        isArray: false,
                        schema: 'summary',
                    },
                    environment: {
                        key: 'environment',
                        name: 'Environment',
                        required: false,
                        uiType: UIType.Input,
                        displayOrder: 2,
                        valueType: ValueType.String,
                        advanced: true,
                        isArray: false,
                        schema: 'environment',
                    },
                    labels: {
                        key: 'labels',
                        name: 'Labels',
                        required: false,
                        uiType: UIType.Input,
                        displayOrder: 3,
                        valueType: ValueType.String,
                        advanced: false,
                        isArray: false,
                        schema: 'labels',
                    },
                },
                moveToAdvanced: ['summary'],
                moveFromAdvanced: ['Environment'],
            } as any);

            expect(component['advancedFields'].map((field) => field.key)).toEqual(['summary']);
            expect(component['commonFields'].map((field) => field.key)).toEqual(['environment', 'labels']);
        });

        const makeField = (key: string, name: string, displayOrder: number, advanced: boolean) => ({
            key,
            name,
            required: false,
            uiType: UIType.Input,
            displayOrder,
            valueType: ValueType.String,
            advanced,
            isArray: false,
            schema: key,
        });

        it('keeps the default layout, with assignee visible, when nothing is configured', () => {
            const component = new CreateIssuePage({});

            component.updateInternals({
                fields: {
                    summary: makeField('summary', 'Summary', 1, false),
                    assignee: makeField('assignee', 'Assignee', 2, true),
                    environment: makeField('environment', 'Environment', 3, true),
                },
                moveToAdvanced: [],
                moveFromAdvanced: [],
            } as any);

            expect(component['commonFields'].map((field) => field.key)).toEqual(['summary', 'assignee']);
            expect(component['advancedFields'].map((field) => field.key)).toEqual(['environment']);
        });

        it('keeps the default layout when the settings are missing', () => {
            const component = new CreateIssuePage({});

            component.updateInternals({
                fields: {
                    assignee: makeField('assignee', 'Assignee', 1, true),
                    environment: makeField('environment', 'Environment', 2, true),
                },
            } as any);

            expect(component['commonFields'].map((field) => field.key)).toEqual(['assignee']);
            expect(component['advancedFields'].map((field) => field.key)).toEqual(['environment']);
        });

        it('does not move parent out of Advanced Options on Data Center', () => {
            const fields = { parent: makeField('parent', 'Parent', 1, true) };

            const dc = new CreateIssuePage({});
            dc.updateInternals({ fields, siteDetails: { isCloud: false }, moveFromAdvanced: ['parent'] } as any);
            expect(dc['advancedFields'].map((field) => field.key)).toEqual(['parent']);

            const cloud = new CreateIssuePage({});
            cloud.updateInternals({ fields, siteDetails: { isCloud: true }, moveFromAdvanced: ['parent'] } as any);
            expect(cloud['commonFields'].map((field) => field.key)).toEqual(['parent']);
        });
    });

    describe('Configure fields', () => {
        it('saves field placement overrides and preserves rules for fields not on the current screen', () => {
            const component = new CreateIssuePage({});
            const postMessageSpy = jest.spyOn(component, 'postMessage');
            jest.spyOn(component, 'setState').mockImplementation((state: any, callback?: () => void) => {
                component.state = { ...component.state, ...state };
                callback?.();
            });
            component.state = {
                ...component.state,
                isErrorBannerOpen: true,
                siteDetails: mockSiteDetails,
                fieldValues: {
                    issuetype: { id: '1', name: 'Task' },
                    project: { key: 'TEST', name: 'Test Project' },
                },
                fields: {
                    summary: {
                        key: 'summary',
                        name: 'Summary',
                        required: true,
                        uiType: UIType.Input,
                        displayOrder: 1,
                        valueType: ValueType.String,
                        advanced: false,
                        isArray: false,
                        schema: 'summary',
                    },
                    environment: {
                        key: 'environment',
                        name: 'Environment',
                        required: false,
                        uiType: UIType.Input,
                        displayOrder: 2,
                        valueType: ValueType.String,
                        advanced: true,
                        isArray: false,
                        schema: 'environment',
                    },
                },
                moveToAdvanced: ['customfield_not_on_screen'],
                moveFromAdvanced: [],
                selectFieldOptions: { site: [mockSiteDetails] },
            };
            component.updateInternals(component.state as any);
            component['openFieldConfig']();

            const { getByRole } = render(component.render());
            expect(getByRole('button', { name: 'Configure fields' }).getAttribute('spacing')).toBe('compact');
            expect(getByRole('button', { name: 'Save' }).textContent).toBe('Save');
            fireEvent.click(getByRole('group', { name: 'Summary location' }).querySelector('input[value="advanced"]')!);
            fireEvent.click(getByRole('group', { name: 'Environment location' }).querySelector('input[value="main"]')!);
            fireEvent.click(getByRole('button', { name: 'Save' }));

            expect(postMessageSpy).toHaveBeenCalledWith({
                action: 'updateCreateIssueFieldLayout',
                moveToAdvanced: ['customfield_not_on_screen', 'summary'],
                moveFromAdvanced: ['environment'],
            });
        });
    });

    describe('Configure fields saving', () => {
        const makeField = (key: string, name: string, advanced: boolean, displayOrder: number) => ({
            key,
            name,
            required: !advanced,
            uiType: UIType.Input,
            displayOrder,
            valueType: ValueType.String,
            advanced,
            isArray: false,
            schema: key,
        });

        const openConfig = (fields: Record<string, any>, moveToAdvanced: string[], moveFromAdvanced: string[]) => {
            const component = new CreateIssuePage({});
            const postMessageSpy = jest.spyOn(component, 'postMessage');
            jest.spyOn(component, 'setState').mockImplementation((state: any, callback?: () => void) => {
                component.state = { ...component.state, ...state };
                callback?.();
            });
            component.state = {
                ...component.state,
                isErrorBannerOpen: true,
                siteDetails: mockSiteDetails,
                fieldValues: {
                    issuetype: { id: '1', name: 'Bug' },
                    project: { key: 'TEST', name: 'Test Project' },
                },
                fields,
                moveToAdvanced,
                moveFromAdvanced,
                selectFieldOptions: { site: [mockSiteDetails] },
            };
            component.updateInternals(component.state as any);
            component['openFieldConfig']();
            return { component, postMessageSpy };
        };

        it('keeps rules for fields that were not changed, even when they match the current screen default', () => {
            // Components is required (main by default) on this issue type, but the rule matters
            // for issue types where it is optional.
            const { component, postMessageSpy } = openConfig(
                { components: makeField('components', 'Components', false, 1) },
                ['priority'],
                ['components'],
            );
            const { getByRole } = render(component.render());
            fireEvent.click(getByRole('button', { name: 'Save' }));

            expect(postMessageSpy).toHaveBeenCalledWith({
                action: 'updateCreateIssueFieldLayout',
                moveToAdvanced: ['priority'],
                moveFromAdvanced: ['components'],
            });
        });

        it('replaces existing rules for a changed field, including rules written by name', () => {
            const { component, postMessageSpy } = openConfig(
                { priority: makeField('priority', 'Priority', false, 1) },
                ['Priority', 'labels'],
                [],
            );
            const { getByRole } = render(component.render());
            fireEvent.click(getByRole('group', { name: 'Priority location' }).querySelector('input[value="main"]')!);
            fireEvent.click(getByRole('button', { name: 'Save' }));

            expect(postMessageSpy).toHaveBeenCalledWith({
                action: 'updateCreateIssueFieldLayout',
                moveToAdvanced: ['labels'],
                moveFromAdvanced: ['priority'],
            });
        });
    });

    describe('Error state rendering', () => {
        it('should show ErrorBanner and form content when isErrorBannerOpen is true', () => {
            const component = new CreateIssuePage({});
            component.state = {
                ...component.state,
                isErrorBannerOpen: true,
                errorDetails: 'Test error message',
                siteDetails: mockSiteDetails,
                fieldValues: {
                    issuetype: { id: '1', name: 'Task' },
                    project: { key: 'TEST', name: 'Test Project' },
                },
                fields: {
                    summary: {
                        key: 'summary',
                        name: 'Summary',
                        required: true,
                        uiType: UIType.Input,
                        displayOrder: 1,
                        valueType: ValueType.String,
                        advanced: false,
                        isArray: false,
                        schema: 'summary',
                    },
                },
                selectFieldOptions: {
                    site: [mockSiteDetails],
                },
            };

            const { container, queryByTestId } = render(component.render());

            // Error banner should be visible
            expect(queryByTestId('error-banner')).not.toBeNull();
            expect(container.textContent).toContain('Error:');
            expect(container.textContent).toContain('Test error message');

            // Form elements SHOULD also be visible (content always shows now)
            expect(queryByTestId('form-header')).not.toBeNull();
            expect(queryByTestId('form-footer')).not.toBeNull();
        });

        it('should show form content when isErrorBannerOpen is false', () => {
            const component = new CreateIssuePage({});
            component.state = {
                ...component.state,
                isErrorBannerOpen: false,
                errorDetails: undefined,
                siteDetails: mockSiteDetails,
                fieldValues: {
                    issuetype: { id: '1', name: 'Task' },
                    project: { key: 'TEST', name: 'Test Project' },
                },
                fields: {
                    summary: {
                        key: 'summary',
                        name: 'Summary',
                        required: true,
                        uiType: UIType.Input,
                        displayOrder: 1,
                        valueType: ValueType.String,
                        advanced: false,
                        isArray: false,
                        schema: 'summary',
                    },
                },
                selectFieldOptions: {
                    site: [mockSiteDetails],
                },
            };

            const { container, queryByTestId } = render(component.render());

            // Form elements should be visible
            expect(queryByTestId('form-header')).not.toBeNull();
            expect(queryByTestId('form-footer')).not.toBeNull();

            // Error banner should NOT be visible
            expect(queryByTestId('error-banner')).toBeNull();
            expect(container.textContent).not.toContain('Error:');
        });
    });

    describe('Missing Scopes Banner rendering', () => {
        it('should show MissingScopesBanner when showEditorMissedScopeBanner is true', () => {
            const component = new CreateIssuePage({});
            component.state = {
                ...component.state,
                showEditorMissedScopeBanner: true,
                siteDetails: mockSiteDetails,
                fieldValues: {
                    issuetype: { id: '1', name: 'Task' },
                    project: { key: 'TEST', name: 'Test Project' },
                },
                fields: {
                    summary: {
                        key: 'summary',
                        name: 'Summary',
                        required: true,
                        uiType: UIType.Input,
                        displayOrder: 1,
                        valueType: ValueType.String,
                        advanced: false,
                        isArray: false,
                        schema: 'summary',
                    },
                },
                selectFieldOptions: {
                    site: [mockSiteDetails],
                },
            };

            const { queryByTestId } = render(component.render());

            // Missing scopes banner should be visible
            expect(queryByTestId('missing-scopes-banner')).not.toBeNull();
        });

        it('should NOT show MissingScopesBanner when showEditorMissedScopeBanner is false', () => {
            const component = new CreateIssuePage({});
            component.state = {
                ...component.state,
                showEditorMissedScopeBanner: false,
                siteDetails: mockSiteDetails,
                fieldValues: {
                    issuetype: { id: '1', name: 'Task' },
                    project: { key: 'TEST', name: 'Test Project' },
                },
                fields: {
                    summary: {
                        key: 'summary',
                        name: 'Summary',
                        required: true,
                        uiType: UIType.Input,
                        displayOrder: 1,
                        valueType: ValueType.String,
                        advanced: false,
                        isArray: false,
                        schema: 'summary',
                    },
                },
                selectFieldOptions: {
                    site: [mockSiteDetails],
                },
            };

            const { queryByTestId } = render(component.render());

            // Missing scopes banner should NOT be visible
            expect(queryByTestId('missing-scopes-banner')).toBeNull();
        });

        it('should call setState to hide banner when dismiss is clicked', () => {
            const component = new CreateIssuePage({});
            component.state = {
                ...component.state,
                showEditorMissedScopeBanner: true,
                siteDetails: mockSiteDetails,
                fieldValues: {
                    issuetype: { id: '1', name: 'Task' },
                    project: { key: 'TEST', name: 'Test Project' },
                },
                fields: {
                    summary: {
                        key: 'summary',
                        name: 'Summary',
                        required: true,
                        uiType: UIType.Input,
                        displayOrder: 1,
                        valueType: ValueType.String,
                        advanced: false,
                        isArray: false,
                        schema: 'summary',
                    },
                },
                selectFieldOptions: {
                    site: [mockSiteDetails],
                },
            };

            // Mock setState
            const setStateSpy = jest.spyOn(component, 'setState');

            const { getByTestId } = render(component.render());

            // Click dismiss button
            const dismissButton = getByTestId('missing-scopes-dismiss');
            dismissButton.click();

            // Verify setState was called to hide the banner
            expect(setStateSpy).toHaveBeenCalledWith({ showEditorMissedScopeBanner: false });
        });

        it('should post openJiraAuth message when onOpen is clicked', () => {
            const component = new CreateIssuePage({});
            const postMessageSpy = jest.spyOn(component, 'postMessage');

            component.state = {
                ...component.state,
                showEditorMissedScopeBanner: true,
                siteDetails: mockSiteDetails,
                fieldValues: {
                    issuetype: { id: '1', name: 'Task' },
                    project: { key: 'TEST', name: 'Test Project' },
                },
                fields: {
                    summary: {
                        key: 'summary',
                        name: 'Summary',
                        required: true,
                        uiType: UIType.Input,
                        displayOrder: 1,
                        valueType: ValueType.String,
                        advanced: false,
                        isArray: false,
                        schema: 'summary',
                    },
                },
                selectFieldOptions: {
                    site: [mockSiteDetails],
                },
            };

            const { getByTestId } = render(component.render());

            // Click open button
            const openButton = getByTestId('missing-scopes-open');
            openButton.click();

            // Verify postMessage was called with openJiraAuth action
            expect(postMessageSpy).toHaveBeenCalledWith({ action: 'openJiraAuth' });
        });
    });

    describe('handleSubmit description conversion', () => {
        const mockDcSiteDetails: DetailedSiteInfo = {
            ...mockSiteDetails,
            isCloud: false,
            name: 'DC Site',
            host: 'jira.example.com',
        };

        it('should convert description to ADF for Cloud site with legacy editor', async () => {
            const component = new CreateIssuePage({});
            const postMessageSpy = jest.spyOn(component, 'postMessage');

            component.state = {
                ...component.state,
                siteDetails: mockSiteDetails, // isCloud: true
                showAtlaskitEditor: false, // legacy editor
                fieldValues: {
                    issuetype: { id: '1', name: 'Task' },
                    project: { key: 'TEST', name: 'Test Project' },
                    summary: 'Test Summary',
                    description: 'Simple description text',
                },
                fields: {
                    summary: {
                        key: 'summary',
                        name: 'Summary',
                        required: true,
                        uiType: UIType.Input,
                        displayOrder: 1,
                        valueType: ValueType.String,
                        advanced: false,
                        isArray: false,
                        schema: 'summary',
                    },
                    description: {
                        key: 'description',
                        name: 'Description',
                        required: false,
                        uiType: UIType.Input,
                        displayOrder: 2,
                        valueType: ValueType.String,
                        advanced: false,
                        isArray: false,
                        schema: 'description',
                    },
                },
                selectFieldOptions: {
                    site: [mockSiteDetails],
                },
            };

            await component.handleSubmit({} as any);

            expect(postMessageSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: 'createIssue',
                    issueData: expect.objectContaining({
                        // Description should be converted to ADF object for Cloud
                        description: expect.objectContaining({
                            type: 'doc',
                            version: 1,
                        }),
                    }),
                }),
            );
        });

        it('should NOT convert description to ADF for Data Center site with legacy editor', async () => {
            const component = new CreateIssuePage({});
            const postMessageSpy = jest.spyOn(component, 'postMessage');

            component.state = {
                ...component.state,
                siteDetails: mockDcSiteDetails, // isCloud: false
                showAtlaskitEditor: false, // legacy editor
                fieldValues: {
                    issuetype: { id: '1', name: 'Task' },
                    project: { key: 'TEST', name: 'Test Project' },
                    summary: 'Test Summary',
                    description: 'Simple description text',
                },
                fields: {
                    summary: {
                        key: 'summary',
                        name: 'Summary',
                        required: true,
                        uiType: UIType.Input,
                        displayOrder: 1,
                        valueType: ValueType.String,
                        advanced: false,
                        isArray: false,
                        schema: 'summary',
                    },
                    description: {
                        key: 'description',
                        name: 'Description',
                        required: false,
                        uiType: UIType.Input,
                        displayOrder: 2,
                        valueType: ValueType.String,
                        advanced: false,
                        isArray: false,
                        schema: 'description',
                    },
                },
                selectFieldOptions: {
                    site: [mockDcSiteDetails],
                },
            };

            await component.handleSubmit({} as any);

            expect(postMessageSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: 'createIssue',
                    issueData: expect.objectContaining({
                        // Description should remain as string for DC
                        description: 'Simple description text',
                    }),
                }),
            );
        });
    });

    describe('sitesAvailable message', () => {
        it('fills the Site dropdown options and selected site', () => {
            const siteA = { id: 'a', name: 'atmjira.indra.es' } as DetailedSiteInfo;
            const siteB = { id: 'b', name: 'jira.indra.es' } as DetailedSiteInfo;
            const component = new CreateIssuePage({});
            const setStateSpy = jest.spyOn(component, 'setState').mockImplementation(() => {});

            const handled = component.onMessageReceived({
                type: 'sitesAvailable',
                sites: [siteA, siteB],
                selectedSite: siteB,
            });

            expect(handled).toBe(true);
            expect(setStateSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    siteDetails: siteB,
                    selectFieldOptions: expect.objectContaining({ site: [siteA, siteB] }),
                }),
            );
        });
    });
});
