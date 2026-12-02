// jira-raw-sample.js — a small raw Jira REST search response, shaped like
// GET /rest/api/3/search/jql?fields=... output, mirroring PAY-2/PAY-3/PAY-4
// from demo-data.js. Used by the adapter unit tests and as a reference for
// what the Forge resolver will receive from the Jira REST fallback channel.

export const jiraRawSample = {
  total: 3,
  issues: [
    {
      key: 'PAY-2',
      fields: {
        summary: 'Payment gateway integration',
        status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
        assignee: { displayName: 'Alice Chen', accountId: 'acc-alice' },
        updated: '2026-11-29T09:00:00.000Z',
        created: '2026-10-05T09:00:00.000Z',
        priority: { name: 'High' },
        issuetype: { name: 'Task' },
        fixVersions: [{ name: 'v2.4' }],
        parent: { key: 'PAY-100', fields: { issuetype: { name: 'Epic' } } },
        issuelinks: [
          {
            type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
            outwardIssue: { key: 'PAY-3' },
          },
          {
            type: { name: 'Relates', inward: 'relates to', outward: 'relates to' },
            outwardIssue: { key: 'PAY-40' },
          },
        ],
        labels: ['payments'],
      },
    },
    {
      key: 'PAY-3',
      fields: {
        summary: 'Fraud check service hookup',
        status: { name: 'To Do', statusCategory: { key: 'new' } },
        assignee: { displayName: 'Carol Wang', accountId: 'acc-carol' },
        updated: '2026-10-17T09:00:00.000Z',
        created: '2026-10-05T09:00:00.000Z',
        priority: { name: 'High' },
        issuetype: { name: 'Task' },
        fixVersions: [{ name: 'v2.4' }],
        parent: { key: 'PAY-100', fields: { issuetype: { name: 'Epic' } } },
        issuelinks: [
          {
            type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
            inwardIssue: { key: 'PAY-2' },
            outwardIssue: { key: 'PAY-4' },
          },
        ],
        labels: [],
      },
    },
    {
      key: 'PAY-4',
      fields: {
        summary: 'Checkout flow rework',
        status: { name: 'To Do', statusCategory: { key: 'new' } },
        assignee: null,
        updated: '2026-11-28T09:00:00.000Z',
        created: '2026-10-05T09:00:00.000Z',
        priority: { name: 'High' },
        issuetype: { name: 'Story' },
        fixVersions: [{ name: 'v2.4' }],
        issuelinks: [
          {
            type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
            inwardIssue: { key: 'PAY-3' },
          },
        ],
        labels: [],
      },
    },
  ],
};
