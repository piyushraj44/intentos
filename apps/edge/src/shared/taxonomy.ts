export const TAXONOMY_VERSION = "playtest-taxonomy-v1" as const;

export const CATEGORIES = [
  "unclear_label",
  "small_target",
  "poor_contrast",
  "missing_feedback",
  "confusing_order",
  "too_much_motion",
  "unrelated",
] as const;
export type Category = (typeof CATEGORIES)[number];
export type IssueCategory = Exclude<Category, "unrelated">;

export const CATEGORY_LABEL: Record<Category, string> = {
  unclear_label: "Could not tell what a control does",
  small_target: "Control too small to tap",
  poor_contrast: "Hard to read",
  missing_feedback: "No sign that it worked",
  confusing_order: "Hard to find in the list",
  too_much_motion: "Too much movement",
  unrelated: "Not about using the page",
};

export const CATEGORY_HYPOTHESIS: Record<IssueCategory, string> = {
  unclear_label: "People do not recognise the save control, so they cannot find it.",
  small_target: "The save control is too small, so taps land beside it.",
  poor_contrast: "Some text or controls are too faint to read comfortably.",
  missing_feedback: "After tapping save, nothing confirms it worked.",
  confusing_order: "The match people want is hard to locate in the list.",
  too_much_motion: "Movement on the page distracts people from the task.",
};

export type Lang = "en" | "bn" | "hi-latn";

export interface Prototype {
  category: Category;
  positives: { text: string; lang: Lang }[];
  contrasts: { text: string; lang: Lang }[];
}

export const PROTOTYPES: Prototype[] = [
  {
    category: "unclear_label",
    positives: [
      { text: "I can't find the save button", lang: "en" },
      { text: "What does the star icon do? I didn't know it saves", lang: "en" },
      { text: "There is no word saying save, just a symbol", lang: "en" },
      { text: "সেভ করার বোতামটা খুঁজে পাচ্ছি না", lang: "bn" },
      { text: "তারা চিহ্নটা দিয়ে কী হয় বুঝতে পারিনি", lang: "bn" },
      { text: "save ka button kahan hai samajh nahi aaya", lang: "hi-latn" },
      { text: "ye star wala icon kya karta hai pata hi nahi chala", lang: "hi-latn" },
    ],
    contrasts: [
      { text: "The save button was easy to find", lang: "en" },
      { text: "I saved it without any trouble", lang: "en" },
      { text: "সেভ বোতামটা সহজেই পেয়ে গেলাম", lang: "bn" },
    ],
  },
  {
    category: "small_target",
    positives: [
      { text: "The button is so tiny I kept missing it", lang: "en" },
      { text: "Hard to tap with my thumb, the icon is too small", lang: "en" },
      { text: "I pressed next to it twice before it worked", lang: "en" },
      { text: "বোতামটা খুব ছোট, বারবার আঙুল ফসকে যাচ্ছে", lang: "bn" },
      { text: "button bahut chhota hai, ungli se dab hi nahi raha", lang: "hi-latn" },
      { text: "chhote icon pe tap karna mushkil hai", lang: "hi-latn" },
    ],
    contrasts: [
      { text: "The buttons are a good size", lang: "en" },
      { text: "Tapping was easy on my phone", lang: "en" },
    ],
  },
  {
    category: "poor_contrast",
    positives: [
      { text: "The grey text is too faint to read", lang: "en" },
      { text: "I can barely see the icon against the dark background", lang: "en" },
      { text: "লেখাগুলো পড়া যাচ্ছে না, রং খুব হালকা", lang: "bn" },
      { text: "text dikh hi nahi raha, color bahut halka hai", lang: "hi-latn" },
      { text: "dark background pe icon nazar nahi aata", lang: "hi-latn" },
    ],
    contrasts: [
      { text: "The colours are easy to read", lang: "en" },
      { text: "I like the dark theme", lang: "en" },
    ],
  },
  {
    category: "missing_feedback",
    positives: [
      { text: "I tapped it but nothing happened", lang: "en" },
      { text: "Did it save? There was no message", lang: "en" },
      { text: "No confirmation after I pressed the button", lang: "en" },
      { text: "চাপ দিলাম কিন্তু কিছুই হলো না", lang: "bn" },
      { text: "সেভ হলো কিনা বুঝতে পারলাম না", lang: "bn" },
      { text: "click kiya par kuch hua hi nahi", lang: "hi-latn" },
      { text: "save hua ya nahi pata nahi chala", lang: "hi-latn" },
    ],
    contrasts: [
      { text: "It showed that the match was saved", lang: "en" },
      { text: "I could see it worked straight away", lang: "en" },
    ],
  },
  {
    category: "confusing_order",
    positives: [
      { text: "I couldn't find the 4 PM match in the list", lang: "en" },
      { text: "The matches are in a confusing order", lang: "en" },
      { text: "Too many rows, I got lost looking for doubles", lang: "en" },
      { text: "চারটের ম্যাচটা তালিকায় খুঁজে পেলাম না", lang: "bn" },
      { text: "matches ka order samajh nahi aaya", lang: "hi-latn" },
      { text: "4 baje wala match list mein dhoondhna pada", lang: "hi-latn" },
    ],
    contrasts: [
      { text: "The schedule is clear and sorted by time", lang: "en" },
      { text: "I found the match right away", lang: "en" },
    ],
  },
  {
    category: "too_much_motion",
    positives: [
      { text: "Things keep moving and it is distracting", lang: "en" },
      { text: "Too much animation, it makes me dizzy", lang: "en" },
      { text: "সবকিছু খুব নড়াচড়া করছে, চোখে লাগছে", lang: "bn" },
      { text: "itna animation kyun hai, aankhon mein chubh raha hai", lang: "hi-latn" },
      { text: "screen hil rahi hai baar baar", lang: "hi-latn" },
    ],
    contrasts: [
      { text: "The page feels calm and still", lang: "en" },
      { text: "The small animation was nice", lang: "en" },
    ],
  },
  {
    category: "unrelated",
    positives: [
      { text: "Who do you think will win the final?", lang: "en" },
      { text: "Is there food at the venue?", lang: "en" },
      { text: "Great tournament, good luck to everyone", lang: "en" },
      { text: "খেলাটা দারুণ হবে", lang: "bn" },
      { text: "kal ka match kaun jeetega", lang: "hi-latn" },
      { text: "mera dost bhi khel raha hai", lang: "hi-latn" },
    ],
    contrasts: [],
  },
];

export function normaliseNote(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u0964\u0965.,!?;:"'()\[\]{}…-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
