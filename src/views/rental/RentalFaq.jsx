import React, { memo, useEffect, useRef } from "react";
import { cubicBezier, planQuestionTop, restingTop } from "./faqFlow";

const DURATION = 460;
const CURVE = [0.2, 0.7, 0.2, 1];
const EASING = `cubic-bezier(${CURVE.join(",")})`;
const ease = cubicBezier(...CURVE);

const answerOf = (item) => item.querySelector(".rt-faq__answer");
const isOn = (item) => item.dataset.on === "true";
const visibleHeight = (item) => (item.open ? answerOf(item).getBoundingClientRect().height : 0);
const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const scrollByInstantly = (top) => window.scrollBy({ top, left: 0, behavior: "instant" });

// One answer is open at a time, and the pressed question settles in the middle of the screen with its answer.
// The DOM owns the open state here: heights animate while the page scrolls in step, so React renders the list once.
function RentalFaq({ items }) {
  const listRef = useRef(null);
  const runningRef = useRef(new Map());
  const flowRef = useRef(0);

  useEffect(() => {
    const running = runningRef.current;
    // Someone who scrolls while an answer opens keeps control of the page.
    const release = () => { flowRef.current += 1; };
    window.addEventListener("wheel", release, { passive: true });
    window.addEventListener("touchmove", release, { passive: true });
    return () => {
      release();
      window.removeEventListener("wheel", release);
      window.removeEventListener("touchmove", release);
      running.forEach((animation) => { animation.onfinish = null; animation.cancel(); });
      running.clear();
    };
  }, []);

  const move = (item, open, animate) => {
    const running = runningRef.current;
    const answer = answerOf(item);
    const previous = running.get(item);
    const fromHeight = visibleHeight(item);
    const fromOpacity = previous ? Number(getComputedStyle(answer).opacity) : Number(item.open);
    if (previous) {
      previous.onfinish = null;
      previous.cancel();
      running.delete(item);
    }

    item.dataset.on = String(open);
    if (!animate || (!open && fromHeight === 0)) {
      item.open = open;
      return;
    }
    if (open) item.open = true;
    const animation = answer.animate(
      [
        { height: `${fromHeight}px`, opacity: fromOpacity },
        { height: `${open ? answer.scrollHeight : 0}px`, opacity: open ? 1 : 0 },
      ],
      { duration: DURATION, easing: EASING, fill: "forwards" }
    );
    running.set(item, animation);
    animation.onfinish = () => {
      if (!open) item.open = false;
      animation.cancel();
      running.delete(item);
    };
  };

  const press = (event) => {
    event.preventDefault();
    const question = event.currentTarget;
    const item = question.parentElement;
    const opening = !isOn(item);
    const animate = !prefersReducedMotion();
    const flow = flowRef.current + 1;
    flowRef.current = flow;

    const others = [...listRef.current.children].filter((other) => other !== item && isOn(other));
    const questionTop = question.getBoundingClientRect().top;
    const openAnswerHeight = visibleHeight(item);
    const documentHeight = document.documentElement.scrollHeight;
    let closingAbove = 0;
    let closingTotal = 0;
    others.forEach((other) => {
      const height = visibleHeight(other);
      closingTotal += height;
      if (other.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING) closingAbove += height;
    });

    others.forEach((other) => move(other, false, animate));
    move(item, opening, animate);
    if (!opening) return;

    const inset = parseFloat(getComputedStyle(listRef.current).getPropertyValue("--rt-inset")) || 0;
    const answerHeight = answerOf(item).scrollHeight;
    const questionHeight = question.getBoundingClientRect().height;
    if (!animate) {
      const top = restingTop({ blockHeight: questionHeight + answerHeight, inset, viewportHeight: window.innerHeight });
      scrollByInstantly(question.getBoundingClientRect().top - top);
      return;
    }

    const finalTop = planQuestionTop({
      questionTop,
      questionHeight,
      answerHeight,
      openAnswerHeight,
      closingAbove,
      closingTotal,
      scrollY: window.scrollY,
      documentHeight,
      viewportHeight: window.innerHeight,
      inset,
    });
    const startedAt = performance.now();
    const follow = (now) => {
      if (flow !== flowRef.current) return;
      const progress = Math.min(1, (now - startedAt) / DURATION);
      const drift = question.getBoundingClientRect().top - (questionTop + (finalTop - questionTop) * ease(progress));
      if (Math.abs(drift) > 0.5) scrollByInstantly(drift);
      if (progress < 1) requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
  };

  // Find-in-page can open an answer without a press.
  const syncToggle = (event) => {
    const item = event.currentTarget;
    if (!item.open || isOn(item) || runningRef.current.has(item)) return;
    [...listRef.current.children].forEach((other) => {
      if (other !== item && isOn(other)) move(other, false, false);
    });
    item.dataset.on = "true";
  };

  return (
    <div className="rt-faq" ref={listRef}>
      {items.map((item, index) => (
        <details key={item.question} className="rt-faq__item" open={index === 0} data-on={index === 0} onToggle={syncToggle}>
          <summary onClick={press}>{item.question}</summary>
          <div className="rt-faq__answer"><p>{item.answer}</p></div>
        </details>
      ))}
    </div>
  );
}

export default memo(RentalFaq);
