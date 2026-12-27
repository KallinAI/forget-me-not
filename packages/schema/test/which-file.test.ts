import { describe, expect, it } from "vitest";
import { whichFile } from "../src/index.ts";

const GOODREADS = "Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies";
const HEADER = '{"type":"header","format":1,"source":"clio","exportedAt":"2026-12-20T19:04:11.000Z"}';
const VISIT = { hierarchyLevel: "0", probability: "0.850000", topCandidate: { placeID: "ChIJ_diner", placeLocation: "geo:41.948400,-87.655300" } };
const [startTime, endTime] = ["2024-05-03T18:30:00.000-05:00", "2024-05-03T21:00:00.000-05:00"];

/** Each file, the way it begins, with which it is. */
const FILES: Record<NonNullable<ReturnType<typeof whichFile>> | "none", Record<string, string>> = {
  goodreads: {
    "as Goodreads writes it": `${GOODREADS}\n1001,Dune,Frank Herbert,"Herbert, Frank",,,,5,4.2,Ace,Paperback,412,1990,1965,2023/05/12,2023/01/02,,,read,,,,1,0\n`,
    "saved again by a spreadsheet": `\uFEFF"Book Id","Title","Author","Exclusive Shelf"\r\n"1001","Dune","Frank Herbert","read"\r\n`,
  },
  timeline: {
    "from an Android phone": JSON.stringify({ semanticSegments: [{ startTime, endTime, timelinePath: [] }], rawSignals: [], userLocationProfile: {} }, null, 2),
    "from an iPhone": JSON.stringify([{ endTime, startTime, visit: VISIT }], null, 2),
    "from an iPhone that begins with something else": JSON.stringify([{ activity: { start: "geo:41.948400,-87.655300", topCandidate: { type: "in subway" } }, endTime, startTime }]),
    "a month from Google": JSON.stringify({ timelineObjects: [{ placeVisit: { location: { latitudeE7: 419484000 } } }] }, null, 2),
    "every point from Google": JSON.stringify({ locations: [{ latitudeE7: 419484000, longitudeE7: -876553000, activity: [{ type: "STILL" }] }] }),
  },
  clio: {
    "an export": `${HEADER}\n{"type":"thing","id":"1","kind":"person","name":"Dana"}\n`,
    "records of one's own, with room in them": '\n  { "type": "header", "format": 1, "source": "my-notes" }\n',
    "one with a slip in its first line, which has to be told apart from something else": '{"type":"header","format":1,"source":"my-notes"\n{"type":"thing","id":"1","kind":"person","name":"Dana"}',
    "an entry that speaks of a Timeline": `{"type":"entry","id":"1","date":"2024-05-03","body":${JSON.stringify('the "semanticSegments" in "locations"')}}`,
  },
  none: {
    "nothing at all": "",
    "a note": "Books to read\n- Dune\n- Babel by R. F. Kuang\n",
    "a note about a file": "Title and Author are in my file from Goodreads, the Book Id is not",
    "another table": "Date,Amount,Shop\n2026/12/01,12.50,Bakery\n",
    "a table of books from elsewhere": "Title,Author,Year\nDune,Frank Herbert,1965\n",
    "something else of a program": '{"color":"DEFAULT","isTrashed":false,"textContent":"milk, eggs"}',
    "a list of a program": '[{"title":"Dune","year":1965}]',
    "a picture": "\uFFFD\uFFFD\uFFFD\uFFFD\u0000\u0010JFIF\u0000\u0001",
  },
};

describe("which file one is", () => {
  for (const [which, files] of Object.entries(FILES)) {
    for (const [about, text] of Object.entries(files)) {
      it(`${which === "none" ? "none of them" : which}: ${about}`, () => {
        expect(whichFile(text)).toBe(which === "none" ? null : which);
      });
    }
  }

  it("goes by the beginning, however large the file is", () => {
    const large = `{"semanticSegments":[${`{"startTime":"${startTime}","endTime":"${endTime}"},`.repeat(200_000)}`;
    const begin = performance.now();
    expect(whichFile(large)).toBe("timeline");
    expect(performance.now() - begin).toBeLessThan(20);
  });
});
