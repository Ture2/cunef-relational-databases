-- Query for a Million: the difficulty of every competitive question (docs/game-quiz.md §18).
-- Study mode lets the student choose a difficulty (easy, medium, hard) and gives every study question a
-- `difficulty` field, the band of its level. The competitive bank keeps the same vocabulary so that both sides
-- describe a question the same way: a generated column, derived from `level` (rungs 1–5 easy, 6–10 medium,
-- 11–15 hard), never written by the upload. The competitive draw does not change: it still takes one question per
-- level (GameCore.draw(bank, seed, mode)), and the Edge Function does not read this column. `if not exists`: a
-- database that already has the column (a local stack that ran this migration under its first name, 20261219120000)
-- takes it as it is.
alter table public.comp_questions
  add column if not exists difficulty text generated always as (
    case when level <= 5 then 'easy' when level <= 10 then 'medium' else 'hard' end
  ) stored;
