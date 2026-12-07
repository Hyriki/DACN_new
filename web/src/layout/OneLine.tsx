// A value of a summary strip (ui Cells) on one line: a long value is cut with an ellipsis and kept whole in the
// title, so one long value does not make the whole strip taller.

export const OneLine = ({ text }: { text: string }) => <span className="block truncate" title={text}>{text}</span>;
