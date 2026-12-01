const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildSuggestionContent,
  createBookmarkEntry,
  formatNoMatchDescription,
  formatSuggestionDescription,
  normalizeText,
  searchBookmarks,
} = require("../.test-dist/search.js");

function makeEntry(overrides = {}) {
  return createBookmarkEntry({
    id: overrides.id ?? "1",
    title: overrides.title ?? "Till Cloud Developer Environments",
    folderPath: overrides.folderPath ?? "Tesco / Till Cloud",
    url:
      overrides.url ??
      "https://dev.azure.com/retailplatform/till-cloud-developer-environments/_build?definitionId=696",
  });
}

test("normalizeText strips protocol, www, punctuation, and casing", () => {
  assert.equal(
    normalizeText("HTTPS://www.Example.com/Till-Cloud?q=Tesco"),
    "example com till cloud q tesco",
  );
});

test("searchBookmarks matches terms distributed across folder path and url", () => {
  const target = makeEntry();
  const distractingTitleOnly = makeEntry({
    id: "2",
    title: "Tesco Help Desk",
    folderPath: "Internal",
    url: "https://support.example.com",
  });
  const distractingUrlOnly = makeEntry({
    id: "3",
    title: "Build 696",
    folderPath: "Azure",
    url: "https://dev.azure.com/example/build",
  });

  const results = searchBookmarks(
    [distractingTitleOnly, distractingUrlOnly, target],
    "tesco till cloud",
  );

  assert.equal(results[0]?.url, target.url);
});

test("searchBookmarks prefers exact title matches over looser folder or url matches", () => {
  const exactTitle = makeEntry({
    id: "1",
    title: "Till Cloud",
    folderPath: "Tesco",
    url: "https://example.com/till-cloud",
  });
  const broadFolderMatch = makeEntry({
    id: "2",
    title: "Developer Environments",
    folderPath: "Tesco / Till Cloud / Builds",
    url: "https://dev.azure.com/retailplatform/builds",
  });

  const results = searchBookmarks([broadFolderMatch, exactTitle], "till cloud");

  assert.equal(results[0]?.id, exactTitle.id);
});

test("formatSuggestionDescription keeps folder context and trims long urls", () => {
  const entry = {
    ...makeEntry({
      url: "https://example.com/" + "very-long-path/".repeat(10) + "result",
    }),
    score: 123,
  };

  const description = formatSuggestionDescription(entry);

  assert.match(description, /<match>Till Cloud Developer Environments<\/match>/);
  assert.match(description, /<dim>Tesco \/ Till Cloud<\/dim>/);
  assert.match(description, /<url>https:\/\/example\.com\/.*\.\.\..*result<\/url>/);
});

test("escaped no-match text and suggestion content stay stable", () => {
  assert.equal(
    formatNoMatchDescription('tesco <cloud> & "build"'),
    "No bookmark matches for <match>tesco &lt;cloud&gt; &amp; &quot;build&quot;</match>",
  );
  assert.equal(buildSuggestionContent(makeEntry({ id: "abc" })), "bookmark:abc");
});
