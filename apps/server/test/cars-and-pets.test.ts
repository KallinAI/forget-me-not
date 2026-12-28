import { describe, expect, it } from "vitest";
import { isPet, isTheCar, mayBePet } from "../src/assist/oldNoteRules.ts";

/** What goes by a name and is nobody: the car, the cat. The words around the name say so. */

describe("a car that goes by a name", () => {
  it("is known by what only a car does or has done to it", () => {
    const cars = [
      "pearl wouldnt start after the regatta, took the ferry back",
      "Pearl won't even turn over, so we rowed instead.",
      "Pearl started right up, after a whole winter under the tarp.",
      "Pearl hit 200,000 miles on the bridge and we all cheered.",
      "Pearl got 40 miles to the gallon in the hills.",
      "Pearl has 190k miles on her now.",
      "The odometer in Pearl says 90,000.",
      "Took Pearl in for an oil change and finished my book in the waiting room.",
      "Dropped Pearl off for new brake pads.",
      "Pearl needs a new muffler, you can hear us from the pier.",
      "Pearl is overdue for an inspection.",
      "An oil change for Pearl, a haircut for me.",
      "Parked Pearl by the boathouse and walked the rest.",
      "Gassed up Pearl and drove to the lake.",
      "Left Pearl by the harbor, and there were two tickets on her by noon.",
      "Another ticket on Pearl.",
      "We took our van Pearl to the lake.",
      "Pearl, our old truck, made it up the hill.",
      "Pearl (the car) smells of wet dog.",
      "A van called Pearl, that is what we drive now.",
      "New tire for Pearl, there was a nail in the old one.",
      "Put the winter tires on Pearl, all by myself.",
      "Flat tire on Pearl again",
    ];
    for (const text of cars) expect([text, isTheCar("Pearl", text)]).toEqual([text, true]);
  });

  it("is nobody who only drives one, or does what sounds like it", () => {
    const people: [string, string][] = [
      ["Dana", "Dana won't start until June."],
      ["Theo", "Theo won't start tonight, and the whole team is mad."],
      ["Theo", "Theo won't start this time, and the whole team is mad."],
      ["Theo", "Theo didn't start, he sat on the bench."],
      ["Leo", "Leo started up again about the kayak."],
      ["Dana", "Dana got an oil change while we waited."],
      ["Dana", "Dana needs new tires for her bike."],
      ["Dana", "Dana got new tires."],
      ["Nina", "Nina rowed 20,000 meters."],
      ["Nina", "Nina has 10,000 miles on her bike."],
      ["Omar", "Omar took his car in for an oil change."],
      ["Omar", "Omar gets 40 mpg in his."],
      ["Omar", "Omar got 40 miles to the gallon in the van."],
      ["Omar", "The truck Omar brought was huge."],
      ["Omar", "Omar, our car and a long road."],
      ["Omar", "In our car Omar sang the whole way."],
      ["Omar", "Omar, our car guy, came by."],
      ["Omar", "Omar broke down."],
      ["Omar", "Omar needed a jump, his battery was dead."],
      ["Dana", "Took Dana in for an X-ray."],
      ["Dana", "Drove Dana to the garage."],
      ["Dana", "Dana had two tickets on her desk."],
      ["Dana", "Dana got a parking ticket."],
      ["Leo", "Parked Leo in front of a cartoon and cooked."],
      ["Omar", "Omar is in the shop until six."],
      ["Dana", "New tires for Dana's bike."],
      ["Omar", "Bought new tires for Omar because his were bald."],
    ];
    for (const [name, text] of people) expect([text, isTheCar(name, text)]).toEqual([text, false]);
  });
});

describe("a pet", () => {
  it("is known by what is said around its name", () => {
    const pets: [string, string][] = [
      ["Biscuit", "her cat biscuit sat in the mashed potatoes"],
      ["Olive", "Her cat called Olive hid under the couch"],
      ["Pickle", "met sofia and her puppy pickle"],
      ["Miso", "Miso the cat came & sat on me"],
      ["Pepper", "Pepper, our old dog, slept all day"],
      ["Murphy", "Took Murphy to the vet because he ate half a glue stick"],
      ["Bruno", "took bruno to the dog park"],
      ["Biscuit", "Biscuit had surgery at the vet today, Nina drove us both home"],
      ["Pepper", "Walked Pepper round the pond twice"],
      ["Gravy", "gravy brought a live mouse in thru the window"],
      ["Biscuit", "Biscuit barked all night"],
      ["Ziggy", "Fixed Ziggy's leash"],
      ["Miso", "Miso hissed at the mailman"],
      ["Pepper", "Pepper wagged all the way to the lighthouse"],
      ["Biscuit", "Biscuit chased a squirrel up the trellis"],
      ["Gravy", "gravy coughed up a hairball on the rug"],
      ["Pepper", "Pepper shed all over my good coat"],
      ["Ziggy", "Ziggy got the zoomies at midnight"],
      ["Biscuit", "Shared the bench with a neighbor and her terrier, Biscuit."],
      ["Gravy", "Our new kitten, Gravy, slept in the bread basket"],
      ["Pickle", "Dana's old dog, Pickle, and I went for a swim"],
      ["Olive", "Met my first corgi, Olive! She has opinions"],
      ["Gravy", "Our new kitten, Gravy, slept and purred all morning"],
    ];
    for (const [name, text] of pets) expect([text, isPet(name, text)]).toEqual([text, true]);
  });

  it("is nobody who only stands next to one, or does what a pet would", () => {
    const people: [string, string][] = [
      ["Theo", "Walked the dog with Theo"],
      ["Theo", "had a hot dog Theo made"],
      ["Theo", "Theo drove us to the vet"],
      ["Theo", "Went with Theo to the vet"],
      ["Theo", "Walked the dog, Theo came along"],
      ["Dana", "Dana the dog walker came by"],
      ["Dana", "Dana, my old friend, called"],
      ["Dana", "Fed Dana's cat"],
      ["Ana", "Ana, her cat and I"],
      ["Ana", "Ana, her dog, both kids and a cake"],
      ["Omar", "Ran into the neighbor, her dog, Omar and a cousin"],
      ["Omar", "Took my dog, Omar, and the kids to the lake"],
      ["Omar", "Took my dog, Omar, Dana and a tent to the lake"],
      ["Omar", "We fed her cat, Omar did the dishes"],
      ["Omar", "Nobody up but my dog, Omar and me"],
      ["Sofia", "met sofia and her puppy pickle"],
      ["Nina", "Biscuit had surgery at the vet today, Nina drove us both home"],
      ["Grace", "Walked Grace to school"],
      ["Mia", "walked Mia around campus"],
      ["Omar", "Omar brought us a live lobster dinner"],
      ["Priya", "Priya brought a cake"],
      ["Joe", "Joe's tail light is out"],
      ["Leo", "Leo hid under the bed until the thunder was over"],
      ["Leo", "Leo chased a ball into the lake"],
    ];
    for (const [name, text] of people) expect([text, isPet(name, text)]).toEqual([text, false]);
  });

  it("may be one where the note speaks of what animals do, and a model has it for one", () => {
    const pets: [string, string][] = [
      ["Miso", "Miso came for the week, in a laundry basket. He purrs like a tractor."],
      ["Miso", "Miso curled up in the salad bowl"],
      ["Pepper", "Pepper slept on my feet the whole way"],
      ["Gravy", "gravy stole a whole loaf off the counter"],
      ["Pepper", "Brushed Pepper on the porch"],
    ];
    for (const [name, text] of pets) expect([text, mayBePet(name, text)]).toEqual([text, true]);
    // A small child is called like that too, and a model takes her for one now and then.
    const people: [string, string][] = [
      ["Juno", "Juno up all night, 102.4. Took her to Dr. Osei. Pink medicine, cartoons."],
      ["Juno", "Took Juno for her first haircut. Screamed."],
      ["Juno", "Juno lost a tooth and found it again in the pancakes."],
      ["Dana", "Dana brought Miso in a laundry basket."],
      ["Juno", "Juno came for the week. The cat hissed all night."],
    ];
    for (const [name, text] of people) expect([text, mayBePet(name, text)]).toEqual([text, false]);
  });
});
