"use client";

import Form from "next/form";
import { SparkleIcon } from "@/components/icons";

const MAX_QUESTION_CHARS = 280;

/** The question box: a plain GET form to /ask, so it works before JavaScript loads. */
export function AskForm({ question = "", autoFocus = false }: { question?: string; autoFocus?: boolean }) {
  return (
    <Form action="/ask" className="relative">
      <label htmlFor="ask-q" className="sr-only">
        Ask a question about Solana tokens
      </label>
      <SparkleIcon size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-accent" />
      <input
        id="ask-q"
        name="q"
        type="search"
        required
        autoFocus={autoFocus}
        defaultValue={question}
        maxLength={MAX_QUESTION_CHARS}
        autoComplete="off"
        enterKeyHint="search"
        placeholder="Ask about Solana tokens, e.g. AI tokens up today with $1M+ liquidity"
        className="ask-field h-13 w-full rounded-2xl pr-[84px] pl-12 text-[15px] placeholder:truncate placeholder:text-subtle focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      <button type="submit" className="btn-primary absolute top-1/2 right-1.5 -translate-y-1/2 !px-4 !py-2">
        Ask
      </button>
    </Form>
  );
}
