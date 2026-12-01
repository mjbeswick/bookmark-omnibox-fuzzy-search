import {
  buildSuggestionContent,
  createBookmarkEntry,
  DEFAULT_OMNIBOX_DESCRIPTION,
  EMPTY_QUERY_DESCRIPTION,
  formatDefaultSuggestionDescription,
  formatNoMatchDescription,
  formatSuggestionDescription,
  searchBookmarks,
  type BookmarkEntry,
} from "./search";

type OmniboxDisposition = "currentTab" | "newForegroundTab" | "newBackgroundTab";

const SUGGESTION_PREFIX = "bookmark:";

let bookmarkIndex: BookmarkEntry[] = [];
let indexRefreshPromise: Promise<void> | null = null;
let latestSuggestions = new Map<string, BookmarkEntry>();

chrome.omnibox.setDefaultSuggestion({
  description: DEFAULT_OMNIBOX_DESCRIPTION,
});

chrome.runtime.onInstalled.addListener(() => {
  queueIndexRefresh("extension install");
});

chrome.runtime.onStartup.addListener(() => {
  queueIndexRefresh("browser startup");
});

chrome.bookmarks.onCreated.addListener(() => {
  queueIndexRefresh("bookmark created");
});

chrome.bookmarks.onChanged.addListener(() => {
  queueIndexRefresh("bookmark changed");
});

chrome.bookmarks.onMoved.addListener(() => {
  queueIndexRefresh("bookmark moved");
});

chrome.bookmarks.onRemoved.addListener(() => {
  queueIndexRefresh("bookmark removed");
});

chrome.bookmarks.onChildrenReordered.addListener(() => {
  queueIndexRefresh("children reordered");
});

chrome.bookmarks.onImportEnded.addListener(() => {
  queueIndexRefresh("bookmark import");
});

chrome.omnibox.onInputChanged.addListener((text, suggest) => {
  void handleInputChanged(text, suggest).catch((error: unknown) => {
    console.error("Failed to generate bookmark suggestions.", error);
    suggest([]);
    chrome.omnibox.setDefaultSuggestion({
      description: "Bookmark search failed. Check the extension service worker log.",
    });
  });
});

chrome.omnibox.onInputEntered.addListener((text, disposition) => {
  void handleInputEntered(text, disposition).catch((error: unknown) => {
    console.error("Failed to open bookmark from omnibox selection.", error);
  });
});

function queueIndexRefresh(reason: string): void {
  void refreshBookmarkIndex().catch((error: unknown) => {
    console.error(`Failed to refresh bookmark index after ${reason}.`, error);
  });
}

function refreshBookmarkIndex(): Promise<void> {
  if (indexRefreshPromise) {
    return indexRefreshPromise;
  }

  indexRefreshPromise = getBookmarkTree()
    .then((tree) => {
      const nextIndex: BookmarkEntry[] = [];
      appendBookmarkEntries(tree, [], nextIndex);
      bookmarkIndex = nextIndex;
    })
    .finally(() => {
      indexRefreshPromise = null;
    });

  return indexRefreshPromise;
}

async function ensureBookmarkIndex(): Promise<void> {
  if (bookmarkIndex.length > 0) {
    return;
  }

  await refreshBookmarkIndex();
}

function appendBookmarkEntries(
  nodes: chrome.bookmarks.BookmarkTreeNode[],
  folderSegments: string[],
  entries: BookmarkEntry[],
): void {
  for (const node of nodes) {
    if (node.url) {
      const title = node.title.trim() || "(untitled)";
      const folderPath = folderSegments.join(" / ");

      entries.push(
        createBookmarkEntry({
          id: node.id,
          title,
          folderPath,
          url: node.url,
        }),
      );

      continue;
    }

    const nextFolderSegments = node.title
      ? [...folderSegments, node.title]
      : folderSegments;

    if (node.children) {
      appendBookmarkEntries(node.children, nextFolderSegments, entries);
    }
  }
}

async function handleInputChanged(
  text: string,
  suggest: (suggestResults: chrome.omnibox.SuggestResult[]) => void,
): Promise<void> {
  await ensureBookmarkIndex();

  const query = text.trim();
  if (!query) {
    latestSuggestions = new Map<string, BookmarkEntry>();
    chrome.omnibox.setDefaultSuggestion({
      description: EMPTY_QUERY_DESCRIPTION,
    });
    suggest([]);
    return;
  }

  const results = searchBookmarks(bookmarkIndex, query);
  latestSuggestions = new Map(
    results.map((entry) => [buildSuggestionContent(entry, SUGGESTION_PREFIX), entry]),
  );

  if (results.length === 0) {
    chrome.omnibox.setDefaultSuggestion({
      description: formatNoMatchDescription(query),
    });
    suggest([]);
    return;
  }

  chrome.omnibox.setDefaultSuggestion({
    description: formatDefaultSuggestionDescription(results[0]),
  });

  suggest(results.map((entry) => toSuggestResult(entry)));
}

async function handleInputEntered(
  text: string,
  disposition: OmniboxDisposition,
): Promise<void> {
  await ensureBookmarkIndex();

  const selectedEntry =
    latestSuggestions.get(text) ?? searchBookmarks(bookmarkIndex, text, 1)[0] ?? null;

  if (!selectedEntry) {
    console.warn(`No bookmark matched the omnibox input: ${text}`);
    return;
  }

  await openBookmarkUrl(selectedEntry.url, disposition);
}

function toSuggestResult(
  entry: ReturnType<typeof searchBookmarks>[number],
): chrome.omnibox.SuggestResult {
  return {
    content: buildSuggestionContent(entry, SUGGESTION_PREFIX),
    description: formatSuggestionDescription(entry),
  };
}

function getBookmarkTree(): Promise<chrome.bookmarks.BookmarkTreeNode[]> {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.getTree((results) => {
      const lastError = chrome.runtime.lastError;
      if (lastError) {
        reject(new Error(lastError.message));
        return;
      }

      resolve(results);
    });
  });
}

function queryActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  return new Promise((resolve, reject) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const lastError = chrome.runtime.lastError;
      if (lastError) {
        reject(new Error(lastError.message));
        return;
      }

      resolve(tabs[0]);
    });
  });
}

function updateTab(tabId: number, url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.tabs.update(tabId, { url }, () => {
      const lastError = chrome.runtime.lastError;
      if (lastError) {
        reject(new Error(lastError.message));
        return;
      }

      resolve();
    });
  });
}

function createTab(url: string, active: boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.tabs.create({ url, active }, () => {
      const lastError = chrome.runtime.lastError;
      if (lastError) {
        reject(new Error(lastError.message));
        return;
      }

      resolve();
    });
  });
}

async function openBookmarkUrl(
  url: string,
  disposition: OmniboxDisposition,
): Promise<void> {
  if (disposition === "newForegroundTab") {
    await createTab(url, true);
    return;
  }

  if (disposition === "newBackgroundTab") {
    await createTab(url, false);
    return;
  }

  const activeTab = await queryActiveTab();
  if (typeof activeTab?.id === "number") {
    await updateTab(activeTab.id, url);
    return;
  }

  await createTab(url, true);
}
