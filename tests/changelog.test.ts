import { parseChangelog, diffSeen } from '../src/cli/changelog';

const FEED = `<rss version="2.0"><channel><title>HighLevel</title><link>https://ideas.gohighlevel.com</link>
<item>
  <guid isPermaLink="false">1</guid>
  <link>https://ideas.gohighlevel.com/changelog/workflow-publish-validation-gate</link>
  <pubDate>Fri, 11 Sep 2026 12:40:16 GMT</pubDate>
  <title>Workflow Publish &amp; Validation Gate</title>
  <description><![CDATA[<p>Publishing a workflow just got safer.</p>]]></description>
</item>
<item>
  <guid isPermaLink="false">2</guid>
  <link>https://ideas.gohighlevel.com/changelog/discover-marketplace-apps-with-ask-ai</link>
  <pubDate>Thu, 10 Sep 2026 13:50:18 GMT</pubDate>
  <title>Discover Marketplace Apps with Ask AI</title>
  <description><![CDATA[<p>Developers can now list apps; a new <strong>Webhook</strong> fires on install.</p>]]></description>
</item>
<item><title>No link</title></item>
</channel></rss>`;

describe('changelog', () => {
  const entries = parseChangelog(FEED);

  it('parses Canny RSS items into entries', () => {
    expect(entries).toHaveLength(2);
    expect(entries[0]).toEqual({
      date: '2026-09-11',
      title: 'Workflow Publish & Validation Gate',
      url: 'https://ideas.gohighlevel.com/changelog/workflow-publish-validation-gate',
      flagged: false,
    });
  });

  it('flags entries whose body mentions developer/webhook', () => {
    expect(entries[1].flagged).toBe(true);
  });

  it('never throws on junk', () => {
    expect(parseChangelog('<html>not rss')).toEqual([]);
    expect(parseChangelog(undefined as unknown as string)).toEqual([]);
  });

  it('diffSeen drops urls already in the seen markdown', () => {
    const seen = '# Seen\n- 2026-09-11 | x | https://ideas.gohighlevel.com/changelog/workflow-publish-validation-gate\n';
    expect(diffSeen(entries, seen).map((e) => e.title)).toEqual(['Discover Marketplace Apps with Ask AI']);
  });
});
