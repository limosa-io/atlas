const paths = new Map(
  Object.entries({
    arrow: "M1 30H62V2L99 50 62 98V70H1Z",
    chevron: "M1 2H73L99 50 73 98H1L26 50Z",
    triangle: "M50 1L99 99H1Z",
    diamond: "M50 1L99 50 50 99 1 50Z",
    flag: "M5 99V5Q30 -3 50 10T96 5V65Q72 74 50 62T10 65V99Z",
    callout: "M1 2H99V76H43L19 99 23 76H1Z",
    "quarter circle": "M1 1A98 98 0 0 1 99 99H1Z",
    person: "M50 3A19 19 0 1 1 49.9 3ZM10 95V80Q10 51 50 51T90 80V95Z",
    building:
      "M15 98V3H85V98H60V78H40V98ZM28 16H42V30H28ZM58 16H72V30H58ZM28 44H42V58H28ZM58 44H72V58H58Z",
    laptop: "M10 10H90V73H10ZM18 18V65H82V18ZM10 77H90L99 90H1Z",
    phone: "M25 2H75V98H25ZM31 12V82H69V12ZM46 88H54V93H46Z",
    mail: "M2 15H98V85H2ZM2 15L50 57 98 15",
    heart: "M50 94C-45 30 23 -24 50 22C77 -24 145 30 50 94Z",
    factory:
      "M3 96V7H16L21 48 53 24V48L96 24V96ZM20 64H32V78H20ZM44 64H56V78H44ZM68 64H80V78H68Z",
    truck:
      "M2 17H62V70H2ZM64 35H81L98 56V70H64ZM22 72A10 10 0 1 1 21.9 72ZM79 72A10 10 0 1 1 78.9 72Z",
    euro: "M85 17Q42 -20 23 36H6V45H21V55H6V64H23Q42 120 85 83L78 73Q47 99 36 64H65V55H33V45H65V36H36Q47 1 78 27Z",
    minus: "M2 39H98V61H2Z",
  }),
);
export function decoration(shape: string, w: number, h: number) {
  const path = paths.get(shape);
  if (path)
    return `<path d="${path}" transform="scale(${w / 100} ${h / 100})" vector-effect="non-scaling-stroke" fill-rule="evenodd" stroke-linejoin="round"`;
  if (shape === "rounded")
    return `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="${Math.min(16, h / 4, w / 4)}"`;
}
