/**
 * Made-up notes that say when things happened, in the ways people keep them,
 * each with the pieces it falls into, written down before the rules were.
 */

export interface DatedText {
  about: string;
  text: string;
  /** Each piece: its date, "?" behind it when its year was worked out, and what it says. */
  right: [date: string, text: string][];
  /** What is left for the lists: their names, and what is on them. */
  lists?: Record<string, string[]>;
  /** Lines that have no date and are on no list. */
  aside?: string[];
  /** The tag the days get from the title they are under. Null when it says nothing about them. */
  tag?: string | null;
}

export const DATED: DatedText[] = [
  {
    about: "a running log with a line for each time",
    text: `5/12/19 - dinner w/ Sam at Joe's, short rib was amazing
5/20/19 - saw Endgame
6/1 - Grandma's birthday, whole family there
12.28.19: new year's trip to Austin
1/3 back home, called Priya`,
    right: [
      ["2019-05-12", "dinner w/ Sam at Joe's, short rib was amazing"],
      ["2019-05-20", "saw Endgame"],
      ["2019-06-01?", "Grandma's birthday, whole family there"],
      ["2019-12-28", "new year's trip to Austin"],
      ["2020-01-03?", "back home, called Priya"],
    ],
  },
  {
    about: "the newest on top",
    text: `1/3/20 ramen with Priya
12/28 flew home from Austin
12/20/19 last day at the old job`,
    right: [
      ["2020-01-03", "ramen with Priya"],
      ["2019-12-28?", "flew home from Austin"],
      ["2019-12-20", "last day at the old job"],
    ],
  },
  {
    about: "a diary with the date above each day",
    text: `May 12, 2019
Long day. Took Grandma Jo to lunch at Joe's Diner, she had the pot roast.

Watched Arrival in the evening.

Sunday, May 19
Brunch with Priya at Lula Cafe.`,
    right: [
      ["2019-05-12", "Long day. Took Grandma Jo to lunch at Joe's Diner, she had the pot roast.\n\nWatched Arrival in the evening."],
      ["2019-05-19?", "Brunch with Priya at Lula Cafe."],
    ],
  },
  {
    about: "the date behind what happened",
    text: `Dinner at Kasama with Priya (3/14/2022)
Saw Hamilton w/ Dana, Oct 2019
Moved to Chicago, 2016
Grandma's 80th birthday - June 2, 2018`,
    right: [
      ["2022-03-14", "Dinner at Kasama with Priya"],
      ["2019-10", "Saw Hamilton w/ Dana"],
      ["2016", "Moved to Chicago"],
      ["2018-06-02", "Grandma's 80th birthday"],
    ],
  },
  {
    about: "a heading for each year, some of it with the day",
    text: `2019
- Jan: started at the new job
- May 12 dinner with Sam at Joe's
- Went to Japan with Dana

2020
- March - everything closed
- 8/3 hike with Priya`,
    right: [
      ["2019-01", "started at the new job"],
      ["2019-05-12", "dinner with Sam at Joe's"],
      ["2019", "Went to Japan with Dana"],
      ["2020-03", "everything closed"],
      ["2020-08-03", "hike with Priya"],
    ],
  },
  {
    about: "markdown with a heading for each day",
    text: `# Log

## 2021-03-14
- pie day, made key lime pie with Priya
- called Mom

## 2021-03-20
- hike at Starved Rock w/ Sam and Dana`,
    right: [
      ["2021-03-14", "pie day, made key lime pie with Priya\ncalled Mom"],
      ["2021-03-20", "hike at Starved Rock w/ Sam and Dana"],
    ],
  },
  {
    about: "a trip, with its year in the title",
    text: `Japan trip 2018
4/2 - landed in Tokyo, ramen at Ichiran
4/3 - teamLab with Dana
4/5-4/7 Kyoto, stayed at a ryokan`,
    right: [
      ["2018-04-02", "landed in Tokyo, ramen at Ichiran"],
      ["2018-04-03", "teamLab with Dana"],
      ["2018-04-05", "4/5-4/7 Kyoto, stayed at a ryokan"],
    ],
  },
  {
    about: "lists with some days between them",
    text: `Books to read
- Dune
- Emma

5/12/19 dinner at Joe's with Sam

Movies 2023
1/5 - Past Lives
1/9 - Heat

May 3 2022: lunch with Grandma`,
    right: [
      ["2019-05-12", "dinner at Joe's with Sam"],
      ["2022-05-03", "lunch with Grandma"],
    ],
    lists: { "Books to read": ["Dune", "Emma"], "Movies 2023": ["Past Lives", "Heat"] },
  },
  {
    about: "no year anywhere",
    text: `5/12 lunch with Sam
5/14 - called Grandma`,
    right: [
      ["05-12", "lunch with Sam"],
      ["05-14", "called Grandma"],
    ],
  },
  {
    about: "the day of the week, the time, and lines that go on",
    text: `Sat 5/11/19 7pm: dinner at Avec w/ Dana
  she had the dates, I had the pork
Sunday May 12th 2019
brunch at Lula, then the park with Sam
- saw a heron`,
    right: [
      ["2019-05-11", "7pm: dinner at Avec w/ Dana\nshe had the dates, I had the pork"],
      ["2019-05-12", "brunch at Lula, then the park with Sam\nsaw a heron"],
    ],
  },
  {
    about: "seasons, holidays and a few days in one",
    text: `Summer 2017 - road trip with Dana out west
Christmas 2018: whole family at Grandma's
May 12-15, 2019: Austin with Priya and Sam
Nov 2019 - started seeing Alex`,
    right: [
      ["2017", "Summer 2017 - road trip with Dana out west"],
      ["2018-12", "Christmas 2018: whole family at Grandma's"],
      ["2019-05-12", "May 12-15, 2019: Austin with Priya and Sam"],
      ["2019-11", "started seeing Alex"],
    ],
  },
  {
    about: "years that are titles",
    text: `Top movies
1. 1917
2. 2001: A Space Odyssey
3. 12 Angry Men`,
    right: [],
    lists: { "Top movies": ["1917", "2001: A Space Odyssey", "12 Angry Men"] },
  },
  {
    about: "books without a heading, one of them a year",
    text: `1984 - George Orwell
Dune - Frank Herbert
Catch-22`,
    right: [],
    lists: { "": ["1984", "Dune", "Catch-22"] },
  },
  {
    about: "birthdays with the day in front",
    text: `Birthdays
March 14 - Grandma Jo
5/2 Sam`,
    right: [],
    lists: { Birthdays: ["Grandma Jo", "Sam"] },
  },
  {
    about: "one thing for each day, in brackets and with stops for slashes",
    text: `[5.1.19] lunch at Bluebird w/ Chloe
[5.3.19] finished Dune, loved it`,
    right: [
      ["2019-05-01", "lunch at Bluebird w/ Chloe"],
      ["2019-05-03", "finished Dune, loved it"],
    ],
  },
  {
    about: "months without a year, and the days by their number",
    text: `**JAN**
- 3rd: Sam & me at Avec
- 10th - dinner with Priya

**FEB**
- 14th: Valentine's at Kasama w/ Alex
- started a pottery class`,
    right: [
      ["01-03", "Sam & me at Avec"],
      ["01-10", "dinner with Priya"],
      ["02-14", "Valentine's at Kasama w/ Alex"],
      ["02", "started a pottery class"],
    ],
  },
  {
    about: "a month with its year, and the ones after it without",
    text: `Nov '23
- 21st: birthday dinner w/ Chloe
Dec
- family at the lake
- mid-December: caught up with Liam`,
    right: [
      ["2023-11-21", "birthday dinner w/ Chloe"],
      ["2023-12", "family at the lake"],
      ["2023-12", "mid-December: caught up with Liam"],
    ],
  },
  {
    about: "the day behind what happened, without a year",
    text: `Lunch with Sam at Joe's, so good, 10/12
Called Grandma, she is fine, 10/14
Mia came over, 11/1`,
    right: [
      ["10-12", "Lunch with Sam at Joe's, so good"],
      ["10-14", "Called Grandma, she is fine"],
      ["11-01", "Mia came over"],
    ],
  },
  {
    about: "scores that look like days",
    text: `Saw Barbie, 8/10
Watched Heat again, 10/10
Went to Kasama with Priya, 9/10`,
    right: [],
    lists: { "": ["Saw Barbie", "Watched Heat again", "Went to Kasama with Priya"] },
  },
  {
    about: "a title with its year in two digits",
    text: `Summer Getaway '23

6/1 - Chez Antoine with Sarah

6/3 - Grandma's place, pancakes again`,
    right: [
      ["2023-06-01", "Chez Antoine with Sarah"],
      ["2023-06-03", "Grandma's place, pancakes again"],
    ],
  },
  {
    about: "the day before the month, as elsewhere in the world",
    text: `Lunch at home with Liam, 10/04
Walk with Sarah, 12/04
Dinner with Mike at the Globe, 15/04`,
    right: [
      ["04-10", "Lunch at home with Liam"],
      ["04-12", "Walk with Sarah"],
      ["04-15", "Dinner with Mike at the Globe"],
    ],
  },
  {
    about: "a trip with an empty line between its days, and hardly a verb",
    text: `The Edinburgh Trip - 2024

4/1 - The Royal Mile. Street mime, kinda pretentious. The World's End, Liam was there.

4/3 - Arthur's Seat. Wind!`,
    right: [
      ["2024-04-01", "The Royal Mile. Street mime, kinda pretentious. The World's End, Liam was there."],
      ["2024-04-03", "Arthur's Seat. Wind!"],
    ],
  },
  {
    about: "months above days that are only names",
    text: `**Jan '24**
* Jan 5: Pizza at Sal's. Me + Leo.

**Feb '24**
* Feb 3: Italian place. Tom, me. Lasagna.`,
    right: [
      ["2024-01-05", "Pizza at Sal's. Me + Leo."],
      ["2024-02-03", "Italian place. Tom, me. Lasagna."],
    ],
  },
  {
    about: "a birthday among other days",
    text: `Saw Sarah & Tom, 3/12

Liam's bday, pizza at Tony's, 3/25

Called Ben, 4/27`,
    right: [
      ["03-12", "Saw Sarah & Tom"],
      ["03-25", "Liam's bday, pizza at Tony's"],
      ["04-27", "Called Ben"],
    ],
  },
  {
    about: "films by year with the day they were seen, after an empty line",
    text: `Movies watched

2023
1/5 - Past Lives
1/9 - Heat`,
    right: [],
    lists: { "Movies watched": ["Past Lives", "Heat"] },
  },
  {
    about: "a trip that goes on after New Year",
    text: `Winter in Lisbon, 2023

12/28 - landed late, soup at the hotel
12/31 - fireworks by the river with Dana
1/2 - Time Out Market, ate everything
1/4 - flew home`,
    right: [
      ["2023-12-28", "landed late, soup at the hotel"],
      ["2023-12-31", "fireworks by the river with Dana"],
      ["2024-01-02?", "Time Out Market, ate everything"],
      ["2024-01-04?", "flew home"],
    ],
  },
  {
    about: "a year with the newest on top",
    text: `Concerts 2023

12/14 - The National with Ben
3/2 - saw Big Thief at the Fillmore
1/20 - jazz night w/ Dana`,
    right: [
      ["2023-12-14", "The National with Ben"],
      ["2023-03-02", "saw Big Thief at the Fillmore"],
      ["2023-01-20", "jazz night w/ Dana"],
    ],
  },
  {
    about: "a journal with its years and where it is from in the title",
    text: `JOURNAL 2018-2019 (from the old phone)

11/3/2018 - dinner with Dana at Joe's
3/14/2019 - pie with Nell`,
    right: [
      ["2018-11-03", "dinner with Dana at Joe's"],
      ["2019-03-14", "pie with Nell"],
    ],
    tag: null,
  },
  {
    about: "a title that reads like a sentence",
    text: `Diary, copied from my phone
3/14/2019 - pie with Nell
6/2/2019 - lunch with Dana`,
    right: [
      ["2019-03-14", "pie with Nell"],
      ["2019-06-02", "lunch with Dana"],
    ],
    tag: null,
  },
  {
    about: "notes from one year to another",
    text: `My notes 2018 to 2019

3/14/2019 - pie with Nell`,
    right: [["2019-03-14", "pie with Nell"]],
    tag: null,
  },
  {
    about: "a title in two lines, and a word at the end",
    text: `My journal
everything I wrote down on the old phone

3/14/2019 - pie with Nell

Sent from my iPhone`,
    right: [["2019-03-14", "pie with Nell"]],
    aside: ["My journal", "everything I wrote down on the old phone", "Sent from my iPhone"],
  },
  {
    about: "a trip in a title that reads like something that happened, and more of that sort",
    text: `Trip to Lisbon with Dana

4/2/2018 - landed late, soup at the hotel
4/3/2018 - Time Out Market

some of this is from memory
the rest I looked up

4/5/2018 - flew home`,
    right: [
      ["2018-04-02", "landed late, soup at the hotel"],
      ["2018-04-03", "Time Out Market"],
      ["2018-04-05", "flew home"],
    ],
    aside: ["Trip to Lisbon with Dana", "some of this is from memory", "the rest I looked up"],
  },
  {
    about: "a line without a date between the days, and a list without a name after them",
    text: `5/12/19 - dinner with Sam at Joe's

from the blue notebook

5/20/19 - saw Endgame
5/21/19 - lunch with Priya

- Dune
- Emma`,
    right: [
      ["2019-05-12", "dinner with Sam at Joe's"],
      ["2019-05-20", "saw Endgame"],
      ["2019-05-21", "lunch with Priya"],
    ],
    lists: { "": ["Dune", "Emma"] },
    aside: ["from the blue notebook"],
  },
  {
    about: "a line between days that says no more than a title would",
    text: `5/12/19 - dinner with Sam at Joe's

that was it for the day

5/20/19 - saw Endgame`,
    right: [
      ["2019-05-12", "dinner with Sam at Joe's"],
      ["2019-05-20", "saw Endgame"],
    ],
    aside: ["that was it for the day"],
  },
  {
    about: "small lists between days: in one line, with a heading of their own, and only two things",
    text: `Misc:

Dune
Emma
Walden

3/14/2019 - pie with Nell

- Heat
- Past Lives

4/2/2019 - lunch with Sam

Board games: Catan, Ticket to Ride`,
    right: [
      ["2019-03-14", "pie with Nell"],
      ["2019-04-02", "lunch with Sam"],
    ],
    lists: { Misc: ["Dune", "Emma", "Walden", "Heat", "Past Lives"], "Board games": ["Catan", "Ticket to Ride"] },
  },
  {
    about: "a list among the days, and a word at the end",
    text: `3/14/2019 - pie with Nell

Books to read
- Dune

4/2/2019 - lunch with Sam

Sent from my iPhone`,
    right: [
      ["2019-03-14", "pie with Nell"],
      ["2019-04-02", "lunch with Sam"],
    ],
    lists: { "Books to read": ["Dune"] },
    aside: ["Sent from my iPhone"],
  },
  {
    about: "a trip with its year in front of the title",
    text: `2018 Japan trip
4/2 - landed in Tokyo, ramen at Ichiran
4/3 - teamLab with Dana`,
    right: [
      ["2018-04-02", "landed in Tokyo, ramen at Ichiran"],
      ["2018-04-03", "teamLab with Dana"],
    ],
    tag: "2018 japan trip",
  },
  {
    about: "a season above its days",
    text: `Winter 2018

12/24 - gave Tessa a blanket
1/2 - long walk with Theo

Summer 2019
6/2 - lunch with Dana at Joe's`,
    right: [
      ["2018-12-24", "gave Tessa a blanket"],
      ["2019-01-02?", "long walk with Theo"],
      ["2019-06-02", "lunch with Dana at Joe's"],
    ],
    tag: null,
  },
  {
    about: "a holiday above its days",
    text: `Christmas 2018
12/24 - dinner at Grandma's
12/25 - gave Omar a kettle`,
    right: [
      ["2018-12-24", "dinner at Grandma's"],
      ["2018-12-25", "gave Omar a kettle"],
    ],
    tag: "christmas 2018",
  },
  {
    about: "a title, and the season it was under it",
    text: `Lisbon
Spring 2018
4/2 - landed late, soup at the hotel
4/3 - Time Out Market with Dana`,
    right: [
      ["2018-04-02", "landed late, soup at the hotel"],
      ["2018-04-03", "Time Out Market with Dana"],
    ],
    tag: "lisbon",
  },
  {
    about: "a journal for each month, with the month in front",
    text: `January 2019 journal

1/3 - dinner with Sam
1/5 - lunch with Priya

February 2019 journal

2/3 - hike with Theo`,
    right: [
      ["2019-01-03", "dinner with Sam"],
      ["2019-01-05", "lunch with Priya"],
      ["2019-02-03", "hike with Theo"],
    ],
    tag: null,
  },
  {
    about: "a title above years, each with its days",
    text: `Concerts

2018
3/2 - saw Big Thief at the Fillmore
12/14 - The National with Ben

2019
1/20 - jazz night w/ Dana
3/3 - Big Thief again`,
    right: [
      ["2018-03-02", "saw Big Thief at the Fillmore"],
      ["2018-12-14", "The National with Ben"],
      ["2019-01-20", "jazz night w/ Dana"],
      ["2019-03-03", "Big Thief again"],
    ],
    tag: "concerts",
  },
  {
    about: "a life in years, with nothing between the year and what happened",
    text: `2009 Left home for Duluth
2012 Met Tessa at choir
2014 We bought the boat
2017 Adopted Biscuit
2021 First year of the greenhouse`,
    right: [
      ["2009", "Left home for Duluth"],
      ["2012", "Met Tessa at choir"],
      ["2014", "We bought the boat"],
      ["2017", "Adopted Biscuit"],
      ["2021", "First year of the greenhouse"],
    ],
  },
  {
    about: "films with their year in front, some called after something that happened",
    text: `1995 Heat
2011 We Bought a Zoo
2014 Left Behind`,
    right: [],
    lists: { "": ["1995 Heat", "2011 We Bought a Zoo", "2014 Left Behind"] },
  },
  {
    about: "a list in one line right under a day, and what there was to eat on another",
    text: `5/12/19 dinner with Tessa, she brought the good cheese
books to read: Dune, Circe, Emma, Piranesi, Walden, Babel, Rebecca, Coraline
we talked until the candles were out
5/14/19 lunch with Priya
food: dumplings, noodles, three kinds of tea and a pear tart`,
    right: [
      ["2019-05-12", "dinner with Tessa, she brought the good cheese\nwe talked until the candles were out"],
      ["2019-05-14", "lunch with Priya\nfood: dumplings, noodles, three kinds of tea and a pear tart"],
    ],
    lists: { "books to read": ["Dune", "Circe", "Emma", "Piranesi", "Walden", "Babel", "Rebecca", "Coraline"] },
  },
];
