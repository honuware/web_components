// The CSS named colors, as NAMES only.
//
// Deliberately no hex values here. A hand-written table of 148 hex codes is a
// table with a typo in it, and it would be a second source of truth for
// something the browser already knows exactly. `resolveCssColor` below asks the
// browser to normalise each name instead, so the swatch you see is by
// construction the color it means.
//
// Grouped by hue so the picker reads as a palette rather than an alphabetical
// wall. Within a group the order is roughly light → dark.
export interface CssColorGroup {
  label: string;
  names: string[];
}

export const CSS_COLOR_GROUPS: CssColorGroup[] = [
  {
    label: 'Reds & pinks',
    names: [
      'mistyrose', 'lightpink', 'pink', 'lightsalmon', 'salmon', 'darksalmon',
      'lightcoral', 'rosybrown', 'indianred', 'tomato', 'coral', 'orangered',
      'red', 'firebrick', 'brown', 'darkred', 'maroon',
      'hotpink', 'palevioletred', 'deeppink', 'mediumvioletred', 'crimson',
    ],
  },
  {
    label: 'Oranges & yellows',
    names: [
      'cornsilk', 'blanchedalmond', 'bisque', 'navajowhite', 'wheat',
      'burlywood', 'tan', 'sandybrown', 'peru', 'chocolate', 'sienna',
      'saddlebrown', 'orange', 'darkorange',
      'lightyellow', 'lemonchiffon', 'lightgoldenrodyellow', 'papayawhip',
      'moccasin', 'peachpuff', 'palegoldenrod', 'khaki', 'darkkhaki',
      'yellow', 'gold', 'goldenrod', 'darkgoldenrod', 'olive', 'darkolivegreen',
    ],
  },
  {
    label: 'Greens',
    names: [
      'honeydew', 'palegreen', 'lightgreen', 'greenyellow', 'chartreuse',
      'lawngreen', 'yellowgreen', 'olivedrab', 'darkseagreen', 'mediumseagreen',
      'seagreen', 'forestgreen', 'green', 'darkgreen', 'lime', 'limegreen',
      'springgreen', 'mediumspringgreen',
    ],
  },
  {
    label: 'Cyans & teals',
    names: [
      'azure', 'lightcyan', 'paleturquoise', 'aquamarine', 'mediumaquamarine',
      'turquoise', 'mediumturquoise', 'darkturquoise', 'aqua', 'cyan',
      'lightseagreen', 'cadetblue', 'darkcyan', 'teal',
    ],
  },
  {
    label: 'Blues',
    names: [
      'aliceblue', 'lightblue', 'powderblue', 'lightskyblue',
      'skyblue', 'deepskyblue', 'lightsteelblue', 'cornflowerblue',
      'steelblue', 'dodgerblue', 'royalblue', 'blue', 'mediumblue',
      'darkblue', 'navy', 'midnightblue',
    ],
  },
  {
    label: 'Purples',
    names: [
      'lavender', 'thistle', 'plum', 'violet', 'orchid', 'magenta', 'fuchsia',
      'mediumorchid', 'mediumpurple', 'blueviolet', 'darkviolet', 'darkorchid',
      'darkmagenta', 'purple', 'indigo', 'slateblue', 'darkslateblue',
      'mediumslateblue', 'rebeccapurple',
    ],
  },
  {
    label: 'Neutrals',
    names: [
      'white', 'snow', 'ivory', 'floralwhite', 'seashell', 'oldlace',
      'linen', 'antiquewhite', 'beige', 'ghostwhite', 'whitesmoke',
      'lavenderblush', 'mintcream', 'gainsboro', 'lightgray', 'silver',
      'darkgray', 'gray', 'dimgray', 'lightslategray', 'slategray',
      'darkslategray', 'black',
    ],
  },
];

// Every name, flattened — for lookups and for the spec's coverage check.
export const CSS_COLOR_NAMES: string[] =
  Array.from(new Set(CSS_COLOR_GROUPS.flatMap((group) => group.names)));

// Ask the browser what a color name means, normalised to #rrggbb.
//
// A canvas 2D context normalises `fillStyle` for us, and does it without
// needing an element in the document — so this works in a detached component
// and in a spec. Returns '' for anything the browser does not recognise, which
// is also how an invalid user-typed value falls out.
//
// Every answer is remembered, and one canvas serves every lookup: this runs
// from template bindings, once per color on every change detection.
const resolvedColors = new Map<string, string>();
let probe: CanvasRenderingContext2D | null | undefined;

export function resolveCssColor(value: string): string {
  const input = (value ?? '').trim();
  if (!input) return '';
  const known = resolvedColors.get(input);
  if (known !== undefined) return known;
  if (probe === undefined) {
    probe = document.createElement('canvas').getContext('2d');
  }
  if (!probe) return '';
  // Set a known value first: assigning an INVALID color leaves fillStyle
  // unchanged rather than throwing, so without this a bad input would silently
  // report whatever was there before.
  probe.fillStyle = '#000000';
  probe.fillStyle = input;
  const first = probe.fillStyle;
  probe.fillStyle = '#ffffff';
  probe.fillStyle = input;
  const second = probe.fillStyle;
  // Agreeing from two different starting points means the value was actually
  // understood, not merely left over.
  const resolved = first === second && typeof first === 'string' && first.startsWith('#')
    ? first.toLowerCase()
    : '';
  resolvedColors.set(input, resolved);
  return resolved;
}
