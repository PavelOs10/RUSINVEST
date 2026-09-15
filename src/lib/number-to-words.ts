/** Сумма прописью для печатных форм счёта и акта. */

const ONES_MASCULINE = ["", "один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"];
const ONES_FEMININE = ["", "одна", "две", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"];
const TEENS = [
  "десять",
  "одиннадцать",
  "двенадцать",
  "тринадцать",
  "четырнадцать",
  "пятнадцать",
  "шестнадцать",
  "семнадцать",
  "восемнадцать",
  "девятнадцать",
];
const TENS = ["", "", "двадцать", "тридцать", "сорок", "пятьдесят", "шестьдесят", "семьдесят", "восемьдесят", "девяносто"];
const HUNDREDS = [
  "",
  "сто",
  "двести",
  "триста",
  "четыреста",
  "пятьсот",
  "шестьсот",
  "семьсот",
  "восемьсот",
  "девятьсот",
];

type Forms = [one: string, few: string, many: string];

const GROUPS: Array<{ forms: Forms; feminine: boolean }> = [
  { forms: ["", "", ""], feminine: false },
  { forms: ["тысяча", "тысячи", "тысяч"], feminine: true },
  { forms: ["миллион", "миллиона", "миллионов"], feminine: false },
  { forms: ["миллиард", "миллиарда", "миллиардов"], feminine: false },
];

export function pluralForm(count: number, forms: Forms) {
  const n = Math.abs(count) % 100;
  if (n >= 11 && n <= 19) return forms[2];
  switch (n % 10) {
    case 1:
      return forms[0];
    case 2:
    case 3:
    case 4:
      return forms[1];
    default:
      return forms[2];
  }
}

function tripletToWords(value: number, feminine: boolean) {
  const words: string[] = [];
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  if (hundreds) words.push(HUNDREDS[hundreds]);
  if (rest >= 10 && rest <= 19) {
    words.push(TEENS[rest - 10]);
  } else {
    const tens = Math.floor(rest / 10);
    const ones = rest % 10;
    if (tens) words.push(TENS[tens]);
    if (ones) words.push(feminine ? ONES_FEMININE[ones] : ONES_MASCULINE[ones]);
  }
  return words;
}

/** «235000» → «двести тридцать пять тысяч» */
export function integerToWords(value: number, feminine = false) {
  const total = Math.floor(Math.abs(value));
  if (total === 0) return "ноль";

  const triplets: number[] = [];
  let rest = total;
  while (rest > 0) {
    triplets.push(rest % 1000);
    rest = Math.floor(rest / 1000);
  }

  const words: string[] = [];
  for (let i = triplets.length - 1; i >= 0; i -= 1) {
    const triplet = triplets[i];
    if (!triplet) continue;
    const group = GROUPS[i] || GROUPS[GROUPS.length - 1];
    const isLastGroup = i === 0;
    words.push(...tripletToWords(triplet, isLastGroup ? feminine : group.feminine));
    if (!isLastGroup) words.push(pluralForm(triplet, group.forms));
  }
  return words.join(" ");
}

function capitalize(text: string) {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

/**
 * «Двести тридцать пять тысяч рублей 00 копеек» — формат печатных форм 1С:
 * рубли прописью, копейки цифрами.
 */
export function amountInWords(amount: number) {
  const safe = Number.isFinite(amount) ? Math.abs(amount) : 0;
  const rubles = Math.floor(safe + 1e-9);
  const kopecks = Math.round((safe - rubles) * 100);
  const rublesWord = pluralForm(rubles, ["рубль", "рубля", "рублей"]);
  const kopecksWord = pluralForm(kopecks, ["копейка", "копейки", "копеек"]);
  return `${capitalize(integerToWords(rubles))} ${rublesWord} ${String(kopecks).padStart(2, "0")} ${kopecksWord}`;
}
