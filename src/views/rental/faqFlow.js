const coefficients = (first, second) => ({
  cubic: 1 - 3 * second + 3 * first,
  square: 3 * second - 6 * first,
  linear: 3 * first,
});
const valueAt = (t, { cubic, square, linear }) => ((cubic * t + square) * t + linear) * t;
const slopeAt = (t, { cubic, square, linear }) => 3 * cubic * t * t + 2 * square * t + linear;

// The same curve CSS draws for cubic-bezier(x1, y1, x2, y2), so scripted scrolling can match a CSS animation.
export const cubicBezier = (x1, y1, x2, y2) => {
  const x = coefficients(x1, x2);
  const y = coefficients(y1, y2);
  return (progress) => {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;
    let t = progress;
    for (let i = 0; i < 8; i += 1) {
      const error = valueAt(t, x) - progress;
      const slope = slopeAt(t, x);
      if (Math.abs(error) < 1e-5 || !slope) break;
      t -= error / slope;
    }
    return valueAt(t, y);
  };
};

const EDGE = 24;
const TALL_BLOCK_GAP = 16;

// Where a question and its answer should rest: centred below the fixed bars, or just under them when too tall to fit.
export const restingTop = ({ blockHeight, inset, viewportHeight }) => {
  const available = viewportHeight - inset;
  return blockHeight <= available - EDGE * 2
    ? inset + (available - blockHeight) / 2
    : inset + TALL_BLOCK_GAP;
};

// Final viewport position of the pressed question once every other answer has closed and its own has opened.
export const planQuestionTop = ({
  questionTop,
  questionHeight,
  answerHeight,
  openAnswerHeight,
  closingAbove,
  closingTotal,
  scrollY,
  documentHeight,
  viewportHeight,
  inset,
}) => {
  const finalOffset = scrollY + questionTop - closingAbove;
  const finalDocumentHeight = documentHeight - closingTotal + (answerHeight - openAnswerHeight);
  const maxScroll = Math.max(0, finalDocumentHeight - viewportHeight);
  const wanted = finalOffset - restingTop({ blockHeight: questionHeight + answerHeight, inset, viewportHeight });
  return finalOffset - Math.min(Math.max(wanted, 0), maxScroll);
};
