import { describe, expect, it } from "vitest";
import { asOnTheMenu } from "../src/assist/dishNames.ts";

/** What somebody had, the way a small model copies it out of a note. */

describe("a dish", () => {
  const eaten = (name: string) => asOnTheMenu(name, false);

  it("goes by its name, however many there were", () => {
    const names: [string, string][] = [
      ["Three pizzas", "Pizza"],
      ["two cheeseburgers", "Cheeseburger"],
      ["Two more hot dogs", "Hot dog"],
      ["half a dozen oysters", "Oysters"],
      ["Four rolls", "Rolls"],
      ["a couple of pancakes", "Pancakes"],
      ["like six dumplings", "Dumplings"],
      ["12 pickled plums", "Pickled plums"],
      ["Another two sandwiches", "Sandwich"],
    ];
    for (const [name, its] of names) expect([name, eaten(name)]).toEqual([name, its]);
  });

  it("goes by its name, also when it was no good", () => {
    const names: [string, string][] = [
      ["Dry scones", "Scones"],
      ["a couple of dry scones", "Scones"],
      ["soggy waffles", "Waffles"],
      ["Greasy and lukewarm pizza", "Pizza"],
    ];
    for (const [name, its] of names) expect([name, eaten(name)]).toEqual([name, its]);
  });

  it("stays what it is where that is part of the name", () => {
    for (const name of ["Seven layer dip", "Seven layer bars", "Three cheese enchiladas", "Three bean chili", "Two hummus", "Five Guys fries", "Dry ribs", "Dry pot", "Pancakes", "Pizzas", "Nine grain rolls", "Six inch subs"]) expect([name, eaten(name)]).toEqual([name, name]);
    // A shop is one, whoever writes it in small letters.
    expect(eaten("five guys fries")).toBe("Five guys fries");
  });
});

describe("a drink", () => {
  const drunk = (name: string) => asOnTheMenu(name, true);

  it("goes by its name, however many there were", () => {
    const names: [string, string][] = [
      ["three bloody marys", "Bloody mary"],
      ["Mimosas", "Mimosa"],
      ["Two beers", "Beer"],
      ["margaritas", "Margarita"],
      ["a few too many whiskeys", "Whiskey"],
      ["White Russians", "White Russian"],
      ["Oat milk lattes", "Oat milk latte"],
    ];
    for (const [name, its] of names) expect([name, drunk(name)]).toEqual([name, its]);
  });

  it("stays what it is where that is part of the name", () => {
    for (const name of ["Four Roses", "Dry martini", "Guinness", "Orange juice", "7 Up", "Dry cider"]) expect([name, drunk(name)]).toEqual([name, name]);
  });
});
