import { describe, expect, it } from "vitest";
import { dayInWords } from "../src/dates.ts";
import { comingHolidays, holidayIn, holidaysIn, holidaysSaid, isOnHoliday, lastTimeInWords } from "../src/holidays.ts";

const on = (name: string, year: number) => holidaysIn(year).find((one) => one.name === name)?.date;

describe("the holidays of a year", () => {
  it("are on the days they were on", () => {
    // Easter has been as early as March 23 and as late as April 25 in these, and 1981 and 2049 are the odd ones of the rule.
    expect([1981, 2000, 2008, 2011, 2019, 2024, 2025, 2026, 2027, 2038, 2049].map((year) => on("Easter", year))).toEqual([
      "1981-04-19", "2000-04-23", "2008-03-23", "2011-04-24", "2019-04-21", "2024-03-31", "2025-04-20", "2026-04-05", "2027-03-28", "2038-04-25", "2049-04-18",
    ]);
    expect([2023, 2024, 2025, 2026, 2027, 2029].map((year) => on("Thanksgiving", year))).toEqual(["2023-11-23", "2024-11-28", "2025-11-27", "2026-11-26", "2027-11-25", "2029-11-22"]);
    expect([2024, 2025, 2026, 2027].map((year) => on("Mother's Day", year))).toEqual(["2024-05-12", "2025-05-11", "2026-05-10", "2027-05-09"]);
    expect([2024, 2025, 2026, 2027].map((year) => on("Father's Day", year))).toEqual(["2024-06-16", "2025-06-15", "2026-06-21", "2027-06-20"]);
    expect([2024, 2025, 2026, 2027].map((year) => on("Memorial Day", year))).toEqual(["2024-05-27", "2025-05-26", "2026-05-25", "2027-05-31"]);
    expect([2024, 2025, 2026, 2027].map((year) => on("Labor Day", year))).toEqual(["2024-09-02", "2025-09-01", "2026-09-07", "2027-09-06"]);
  });

  it("come in the order of the year", () => {
    expect(holidaysIn(2026).map(({ name }) => name)).toEqual([
      "Valentine's Day", "St. Patrick's Day", "Easter", "Mother's Day", "Memorial Day", "Father's Day", "Fourth of July", "Labor Day", "Halloween", "Thanksgiving", "Christmas", "New Year's Eve",
    ]);
  });

  it("have the days around them that belong to them", () => {
    const days = Object.fromEntries(holidaysIn(2026).map(({ name, from, to }) => [name, `${from} ${to}`]));
    expect(days).toMatchObject({ Christmas: "2026-12-24 2026-12-25", "New Year's Eve": "2026-12-31 2027-01-01", "Memorial Day": "2026-05-23 2026-05-25", "Labor Day": "2026-09-05 2026-09-07", Easter: "2026-04-05 2026-04-05" });
  });
});

describe("holidays in somebody's words", () => {
  const said = (text: string) => holidaysSaid(text).map((one) => `${one.said}: ${one.name}`);

  it("are found however they are said, and the longer name counts", () => {
    expect(said("What did we do on Christmas Eve?")).toEqual(["Christmas Eve: Christmas Eve"]);
    expect(said("who came for xmas")).toEqual(["xmas: Christmas"]);
    expect(said("Where are the New Year’s Eve hats?")).toEqual(["New Year’s Eve: New Year's Eve"]);
    expect(said("NYE at the lake, then New Years Day in bed")).toEqual(["NYE: New Year's Eve", "New Years Day: New Year's Day"]);
    expect(said("Fireworks on the 4th of July")).toEqual(["the 4th of July: Fourth of July"]);
    expect(said("mothers day, Father's Day, St Patrick's and valentines")).toEqual(["mothers day: Mother's Day", "Father's Day: Father's Day", "St Patrick's: St. Patrick's Day", "valentines: Valentine's Day"]);
    expect(said("From Thanksgiving to Christmas")).toEqual(["Thanksgiving: Thanksgiving", "Christmas: Christmas"]);
  });

  it("are not in words that only look like one", () => {
    for (const text of ["Watched Bill Nye with the kids", "A postcard from Easter Island", "A new year, a new notebook", "My New Year's resolutions", "Mother's old house", "in the new year", "July 4 people came"]) expect([text, said(text)]).toEqual([text, []]);
  });

  it("have days of their own", () => {
    const days = (text: string, year: number) => holidaysSaid(text).map((one) => holidayIn(one, year)).map(({ from, date, to }) => `${from} ${date} ${to}`);
    expect(days("Christmas Eve", 2026)).toEqual(["2026-12-24 2026-12-24 2026-12-24"]);
    expect(days("Christmas Day", 2026)).toEqual(["2026-12-25 2026-12-25 2026-12-25"]);
    expect(days("Christmas", 2026)).toEqual(["2026-12-24 2026-12-25 2026-12-25"]);
    expect(days("New Year's", 2026)).toEqual(["2026-12-31 2026-12-31 2027-01-01"]);
    expect(days("New Year's Day", 2026)).toEqual(["2026-01-01 2026-01-01 2026-01-01"]);
    // As in the list of them.
    for (const holiday of holidaysIn(2026)) expect(holidayIn(holiday, 2026)).toEqual(holiday);
  });

  it("tell whether something was on one of them", () => {
    const [christmas, eve, thanksgiving] = ["Christmas", "New Year's Eve", "Thanksgiving"].map((name) => ({ name })) as [{ name: string }, { name: string }, { name: string }];
    expect(["2019-12-24", "2026-12-25", "2026-12-26", "2026-12", "2026", "unknown"].map((day) => isOnHoliday(day, christmas))).toEqual([true, true, false, false, false, false]);
    expect(["2026-12-31", "2027-01-01", "2027-01-02"].map((day) => isOnHoliday(day, eve))).toEqual([true, true, false]);
    expect(["2025-11-27", "2026-11-27", "2026-11-26"].map((day) => isOnHoliday(day, thanksgiving))).toEqual([true, false, true]);
  });
});

describe("holidays coming up", () => {
  const coming = (today: string, within: number) => comingHolidays(today, within).map(({ name, date }) => `${name} ${date}`);

  it("are those within some days, over the turn of the year too", () => {
    expect(coming("2026-12-24", 14)).toEqual(["Christmas 2026-12-25", "New Year's Eve 2026-12-31"]);
    expect(coming("2026-12-26", 60)).toEqual(["New Year's Eve 2026-12-31", "Valentine's Day 2027-02-14"]);
    expect(coming("2027-01-05", 30)).toEqual([]);
  });

  it("count the day itself, and not the one after", () => {
    expect(coming("2026-12-25", 3)).toEqual(["Christmas 2026-12-25"]);
    expect(coming("2026-12-26", 3)).toEqual([]);
    expect(coming("2027-01-01", 3)).toEqual([]);
    expect(coming("2026-11-19", 7)).toEqual(["Thanksgiving 2026-11-26"]);
    expect(coming("2026-11-19", 6)).toEqual([]);
  });
});

describe("the last one in words", () => {
  const said = (date: string, last: { year: number; date: string; said: string[]; more: number }) => lastTimeInWords({ date, last });

  it("says which year, and what there was", () => {
    expect(said("2026-11-26", { year: 2025, date: "2025-11-27", said: ["Dinner at Grandma's", "Long walk"], more: 0 })).toBe("Last year: Dinner at Grandma's · Long walk");
    expect(said("2026-11-26", { year: 2019, date: "2019-11-28", said: ["Dinner at Grandma's", "Long walk"], more: 3 })).toBe("In 2019: Dinner at Grandma's · Long walk · 3 more");
    // New Year's Eve of last year may have gone on into this one.
    expect(said("2026-12-31", { year: 2025, date: "2026-01-01", said: ["Brunch with Dana"], more: 0 })).toBe("Last year: Brunch with Dana");
  });

  it("writes a day without its year", () => {
    expect(dayInWords("2026-11-26")).toBe("Thursday, November 26");
    expect(dayInWords("2027-01-02")).toBe("Saturday, January 2");
  });
});
