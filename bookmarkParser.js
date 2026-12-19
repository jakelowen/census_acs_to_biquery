import fs from "node:fs";

// Path to your doc_data.txt file
const docDataPath =
  "/Users/jakelowen/code/gpsimpact/mowin_election_results/doc_data.txt";

// Read the doc_data.txt file
const docData = fs.readFileSync(docDataPath, "utf8");

// Parse the bookmarks and create a mapping
function parseBookmarks(docDataContent) {
  const lines = docDataContent.split("\n");

  // Extract total number of pages
  const pagesLine = lines.find((line) => line.startsWith("NumberOfPages:"));
  const totalPages = pagesLine ? parseInt(pagesLine.split(":")[1].trim()) : 0;

  // Create page-to-bookmark mapping
  const pageToBookmarks = {};

  // Initialize with empty arrays for each page
  for (let i = 1; i <= totalPages; i++) {
    pageToBookmarks[i] = [];
  }

  let currentBookmark = null;

  lines.forEach((line) => {
    if (line.startsWith("BookmarkBegin")) {
      currentBookmark = {};
    } else if (line.startsWith("BookmarkTitle:") && currentBookmark !== null) {
      currentBookmark.title = line.substring("BookmarkTitle:".length).trim();
    } else if (line.startsWith("BookmarkLevel:") && currentBookmark !== null) {
      currentBookmark.level = parseInt(
        line.substring("BookmarkLevel:".length).trim()
      );
    } else if (
      line.startsWith("BookmarkPageNumber:") &&
      currentBookmark !== null
    ) {
      const pageNumber = parseInt(
        line.substring("BookmarkPageNumber:".length).trim()
      );
      currentBookmark.pageNumber = pageNumber;

      // Add this bookmark to the corresponding page
      if (pageToBookmarks[pageNumber]) {
        pageToBookmarks[pageNumber].push({
          title: currentBookmark.title,
          level: currentBookmark.level,
        });
      }

      currentBookmark = null;
    }
  });

  return {
    totalPages,
    pageToBookmarks,
  };
}

// Create a more structured hierarchy of the bookmarks
function createBookmarkHierarchy(pageToBookmarks) {
  const hierarchyByPage = {};

  for (const [pageNumber, bookmarks] of Object.entries(pageToBookmarks)) {
    // Sort bookmarks by level (ascending)
    const sortedBookmarks = [...bookmarks].sort((a, b) => a.level - b.level);

    // Create hierarchy
    const hierarchy = {};
    let currentPath = [];

    sortedBookmarks.forEach((bookmark) => {
      // Adjust the current path based on the bookmark level
      currentPath = currentPath.slice(0, bookmark.level - 1);
      currentPath.push(bookmark.title);

      // Build the hierarchy object
      let current = hierarchy;
      for (let i = 0; i < currentPath.length - 1; i++) {
        if (!current[currentPath[i]]) {
          current[currentPath[i]] = {};
        }
        current = current[currentPath[i]];
      }

      // Add the leaf node
      const leafName = currentPath[currentPath.length - 1];
      if (!current[leafName]) {
        current[leafName] = true;
      }
    });

    hierarchyByPage[pageNumber] = hierarchy;
  }

  return hierarchyByPage;
}

// Identify precincts and races for each page
function createPageMetadata(pageToBookmarks) {
  const pageMetadata = {};

  for (const [pageNumber, bookmarks] of Object.entries(pageToBookmarks)) {
    // Initialize metadata for this page
    pageMetadata[pageNumber] = {
      precinct: null,
      race: null,
      fullPath: [],
    };

    // Process bookmarks for this page
    bookmarks.forEach((bookmark) => {
      if (bookmark.level === 1) {
        // Level 1 is typically the precinct
        pageMetadata[pageNumber].precinct = bookmark.title;
        pageMetadata[pageNumber].fullPath.push(bookmark.title);
      } else if (bookmark.level === 2) {
        // Level 2 is typically the race/contest
        pageMetadata[pageNumber].race = bookmark.title;
        pageMetadata[pageNumber].fullPath.push(bookmark.title);
      } else {
        // For deeper levels, just add to the full path
        pageMetadata[pageNumber].fullPath.push(bookmark.title);
      }
    });
  }

  return pageMetadata;
}

// Create a mapping from page numbers to image filenames
function createPageToFileMapping(totalPages, outputDir) {
  const mapping = {};

  for (let i = 1; i <= totalPages; i++) {
    const paddedNumber = i.toString().padStart(4, "0");
    mapping[i] = `page_${paddedNumber}.pdf`;
  }

  return mapping;
}

// Main execution
function main() {
  const { totalPages, pageToBookmarks } = parseBookmarks(docData);
  const hierarchyByPage = createBookmarkHierarchy(pageToBookmarks);
  const pageMetadata = createPageMetadata(pageToBookmarks);
  const fileMapping = createPageToFileMapping(
    totalPages,
    "/Users/jakelowen/code/gpsimpact/mowin_election_results/split_pages"
  );

  // Combine everything into a comprehensive mapping
  const pageMapping = {};

  for (let i = 1; i <= totalPages; i++) {
    pageMapping[i] = {
      file: fileMapping[i],
      ...pageMetadata[i],
      bookmarks: pageToBookmarks[i],
    };
  }

  // Output the results to a JSON file
  const outputPath =
    "/Users/jakelowen/code/gpsimpact/mowin_election_results/page_mapping.json";
  fs.writeFileSync(outputPath, JSON.stringify(pageMapping, null, 2));

  console.log(`Page mapping created and saved to ${outputPath}`);

  // Generate a CSV version for easier viewing/import
  const csvRows = ["page_number,file_name,precinct,race"];

  for (let i = 1; i <= totalPages; i++) {
    if (pageMapping[i]) {
      // Escape commas in values
      const precinct = pageMapping[i].precinct
        ? `"${pageMapping[i].precinct.replace(/"/g, '""')}"`
        : "";
      const race = pageMapping[i].race
        ? `"${pageMapping[i].race.replace(/"/g, '""')}"`
        : "";

      csvRows.push(`${i},${pageMapping[i].file},${precinct},${race}`);
    }
  }

  const csvOutputPath =
    "/Users/jakelowen/code/gpsimpact/mowin_election_results/page_mapping.csv";
  fs.writeFileSync(csvOutputPath, csvRows.join("\n"));

  console.log(`CSV mapping created and saved to ${csvOutputPath}`);

  // Print sample of the mapping
  console.log("\nSample mapping for the first 5 pages:");
  for (let i = 1; i <= 5; i++) {
    console.log(`Page ${i}:`);
    console.log(`  File: ${pageMapping[i].file}`);
    console.log(`  Precinct: ${pageMapping[i].precinct}`);
    console.log(`  Race: ${pageMapping[i].race}`);
    console.log();
  }
}

main();
