import type { ReactNode } from "react";

// Shared vector marks stay sharp on both the board and small move-list chips.
const bang = <path d="M-2.55 5h5.1L1.9 18h-3.8ZM-2.1 20h4.2v4.4h-4.2Z" />;
const question = (
  <path d="M-5.55 11c0-3.6 2.2-5.7 5.65-5.7 3.6 0 5.65 2 5.65 5 0 4.65-4 4.7-4 7.7h-3.8c0-4.45 3.8-5.1 3.8-7.45 0-1.1-.7-1.75-1.8-1.75-1.2 0-1.8.7-1.8 2.2ZM-2.15 20h4.1v4.1h-4.1Z" />
);

const marks: Record<string, [string, ReactNode]> = {
  Brilliant: [
    "#23bda7",
    <g>
      <g transform="translate(11 0)">{bang}</g>
      <g transform="translate(19 0)">{bang}</g>
    </g>,
  ],
  Great: ["#76a1c6", <g transform="translate(15 0)">{bang}</g>],
  Tricky: [
    "#8467ec",
    <g>
      <g transform="translate(9 0)">{bang}</g>
      <g transform="translate(19 0)">{question}</g>
    </g>,
  ],
  Book: [
    "#cf9c74",
    <path d="M5 7.4c4-.8 7 .2 9 1.8v14c-2-1.6-5-2.6-9-1.8Zm20 0c-4-.8-7 .2-9 1.8v14c2-1.6 5-2.6 9-1.8Z" />,
  ],
  Best: [
    "#81b64c",
    <path d="M15 3.4 18.3 11l8.2.7-6.2 5.4 1.9 8L15 20.9 7.8 25l1.9-8-6.2-5.4 8.2-.7Z" />,
  ],
  Excellent: [
    "#81b64c",
    <path d="M5 13h4v11H5zM10.6 13c2.8-2.3 3.7-5.1 4.6-8.3 3.8-.4 4.1 2.9 2.7 6.9h5a2.4 2.4 0 0 1 2.3 3l-2.1 7.1a3 3 0 0 1-2.9 2.1h-5.8l-3.8-.9Z" />,
  ],
  Good: ["#96b47d", <path d="m4.7 15.7 3-3.2 5 4.9 9-10 3.5 3-12.3 13Z" />],
  Inaccuracy: [
    "#f1bc36",
    <g>
      <g transform="translate(11.5 0)">{question}</g>
      <g transform="translate(21 0)">{bang}</g>
    </g>,
  ],
  Mistake: ["#fa9c4a", <g transform="translate(15 0)">{question}</g>],
  Miss: [
    "#ff7666",
    <path d="m6.5 9.6 3.1-3.1 5.4 5.4 5.4-5.4 3.1 3.1-5.4 5.4 5.4 5.4-3.1 3.1-5.4-5.4-5.4 5.4-3.1-3.1 5.4-5.4Z" />,
  ],
  Blunder: [
    "#fa4639",
    <g transform="translate(1.5 1.5) scale(.9)">
      <g transform="translate(8.5 0)">{question}</g>
      <g transform="translate(21.5 0)">{question}</g>
    </g>,
  ],
};

export const grades = Object.keys(marks);
export const gradeColor = (grade: string) => marks[grade][0];

export function MoveBadge({
  grade,
  onBoard = false,
}: {
  grade: string;
  onBoard?: boolean;
}) {
  const [color, mark] = marks[grade];
  return (
    <svg
      role="img"
      aria-label={grade}
      className={onBoard ? "moveBadge onBoard" : "moveBadge"}
      viewBox="0 0 30 30"
      fill="white"
    >
      <title>{grade}</title>
      <circle cx="15" cy="15" r="15" fill={color} />
      {mark}
    </svg>
  );
}
