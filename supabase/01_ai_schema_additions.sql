-- ============================================================================
-- CampusFix - schema additions required by the AI module (Member 4)
--
-- Owner of the base schema: Member 3.
-- This file holds ONLY what the intelligent features need on top of the
-- profiles / issues / issue_updates tables. It is written to be idempotent and
-- additive: every statement is IF NOT EXISTS or ADD COLUMN IF NOT EXISTS, so
-- running it against a database that already has the base tables is safe and
-- repeatable.
--
-- Run it in the Supabase SQL editor AFTER the base schema exists.
--
-- Why the AI results are stored at all, rather than recomputed on demand:
--   1. Auditability. PS 9 asks for an auditable history from report to
--      resolution. "The AI recommended High and the admin chose Medium" is
--      part of that history, and it cannot be reconstructed later because the
--      weights and lexicons will have changed.
--   2. Cost and latency. The dashboard lists hundreds of issues; re-analysing
--      each one on every page load would be both slow and wasteful.
--   3. Honesty. Storing the suggestion separately from the final value is what
--      makes it visible that a human overrode the machine.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 1. AI suggestion columns on `issues`
--
-- Deliberately separate from the authoritative category / priority /
-- department columns. The AI writes only the `ai_*` columns; a human writes the
-- authoritative ones. That separation is what lets the UI show "AI suggested
-- Plumbing, admin chose Infrastructure" and what guarantees the AI can never
-- silently change a decision an administrator made.
-- ----------------------------------------------------------------------------

alter table public.issues
  add column if not exists ai_suggested_category text,
  add column if not exists ai_category_confidence numeric(4, 3),
  add column if not exists ai_suggested_priority text,
  add column if not exists ai_priority_score numeric(5, 2),
  add column if not exists ai_suggested_department text,
  -- The full explanation payload: factors, reasons and per-signal scores.
  -- jsonb rather than separate columns because the shape is owned by the AI
  -- module and will evolve; the database should not need a migration every
  -- time a new reason code is added.
  add column if not exists ai_explanation jsonb,
  -- Which engine produced the suggestion: rules | llm | hybrid | llm-unavailable.
  add column if not exists ai_engine text,
  add column if not exists ai_module_version text,
  -- Headline scores (0..100) shown beside the priority on the admin dashboard.
  add column if not exists ai_severity_score numeric(5, 1),
  add column if not exists ai_safety_score numeric(5, 1),
  add column if not exists ai_urgency_score numeric(5, 1),
  add column if not exists ai_frequency_score numeric(5, 1),
  -- Advisory spam suspicion: none | low | elevated | high. Flags a row for
  -- closer admin attention; it never rejects anything.
  add column if not exists ai_spam_suspicion text,
  add column if not exists ai_spam_score numeric(4, 3),
  add column if not exists ai_analyzed_at timestamptz,
  -- Set when the report mentions a possible hazard. PS 9 requires these to be
  -- flagged for prompt human review, so the flag lives in the database where
  -- the dashboard can filter and sort on it, not only in a transient response.
  add column if not exists requires_safety_review boolean not null default false,
  -- True once a human has looked at the safety flag. Never set by the AI.
  add column if not exists safety_reviewed_by uuid references public.profiles (id),
  add column if not exists safety_reviewed_at timestamptz;

comment on column public.issues.ai_suggested_category is
  'Category suggested by the AI module. Advisory only; `category` is authoritative.';
comment on column public.issues.ai_explanation is
  'Full explanation payload (priority factors, reasons, duplicate signals) as returned by /api/ai/analyze.';
comment on column public.issues.requires_safety_review is
  'Set by the AI module when a report mentions a possible hazard. The AI must never clear this; only a human review may.';


-- Keep the suggestion values inside the same taxonomy as the authoritative
-- columns. A constraint here is cheap insurance: it means a bug in the AI
-- layer surfaces as a failed insert rather than as a dashboard full of
-- categories nobody can filter on.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'issues_ai_category_check'
  ) then
    alter table public.issues add constraint issues_ai_category_check
      check (
        ai_suggested_category is null or ai_suggested_category in (
          'Electrical',
          'Plumbing',
          'Classroom Equipment',
          'Infrastructure',
          'Cleanliness and Hygiene',
          'Internet and Connectivity',
          'Other'
        )
      );
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'issues_ai_priority_check'
  ) then
    alter table public.issues add constraint issues_ai_priority_check
      check (
        ai_suggested_priority is null
        or ai_suggested_priority in ('Low', 'Medium', 'High', 'Critical')
      );
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'issues_ai_engine_check'
  ) then
    alter table public.issues add constraint issues_ai_engine_check
      check (
        ai_engine is null
        or ai_engine in ('rules', 'llm', 'hybrid', 'llm-unavailable')
      );
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'issues_ai_spam_check'
  ) then
    alter table public.issues add constraint issues_ai_spam_check
      check (
        ai_spam_suspicion is null
        or ai_spam_suspicion in ('none', 'low', 'elevated', 'high')
      );
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'issues_ai_score_ranges'
  ) then
    alter table public.issues add constraint issues_ai_score_ranges
      check (
        coalesce(ai_severity_score, 0) between 0 and 100
        and coalesce(ai_safety_score, 0) between 0 and 100
        and coalesce(ai_urgency_score, 0) between 0 and 100
        and coalesce(ai_frequency_score, 0) between 0 and 100
      );
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'issues_ai_confidence_range'
  ) then
    alter table public.issues add constraint issues_ai_confidence_range
      check (
        ai_category_confidence is null
        or (ai_category_confidence >= 0 and ai_category_confidence <= 1)
      );
  end if;
end $$;


-- ----------------------------------------------------------------------------
-- 2. `issue_relationships` - possible duplicate pairs awaiting review
--
-- This is the table PS 9 section 8.4 asks for. The crucial design point is
-- that a suggested duplicate is a *row here*, not a mutation of the reported
-- issue. The second report keeps its own identity and its own reporter, who
-- can still follow the resolution; linking only records that two rows describe
-- one underlying problem. Nothing is ever discarded.
-- ----------------------------------------------------------------------------

create table if not exists public.issue_relationships (
  id uuid primary key default gen_random_uuid (),

  -- The newer report that may be a duplicate.
  issue_id uuid not null references public.issues (id) on delete cascade,
  -- The older report it may duplicate, which becomes the main issue if linked.
  related_issue_id uuid not null references public.issues (id) on delete cascade,

  -- 0..1 fused similarity from the duplicate detector.
  similarity_score numeric(4, 3) not null,
  -- likely_duplicate | possible_duplicate | weak_match
  verdict text not null,
  -- Per-signal breakdown and reason list, so the review UI can explain itself
  -- months later without re-running a detector whose weights have changed.
  signals jsonb,

  -- pending | confirmed | rejected. Starts pending: the AI may suggest, only a
  -- human may decide.
  review_status text not null default 'pending',
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  review_note text,

  -- True when either report looks safety-critical. Such pairs must never be
  -- bulk-merged, even if an operator adds a bulk action later.
  do_not_auto_merge boolean not null default false,

  detected_by text not null default 'rules',
  created_at timestamptz not null default now(),

  constraint issue_relationships_verdict_check
    check (verdict in ('likely_duplicate', 'possible_duplicate', 'weak_match')),
  constraint issue_relationships_review_check
    check (review_status in ('pending', 'confirmed', 'rejected')),
  constraint issue_relationships_score_range
    check (similarity_score >= 0 and similarity_score <= 1),
  -- An issue cannot duplicate itself.
  constraint issue_relationships_distinct check (issue_id <> related_issue_id),
  -- One suggestion per ordered pair, so re-running analysis cannot pile up
  -- identical rows for an administrator to wade through.
  constraint issue_relationships_unique_pair unique (issue_id, related_issue_id)
);

comment on table public.issue_relationships is
  'Possible duplicate pairs detected by the AI module. Every row requires human review; confirming one links the newer report to a main issue rather than deleting it.';


-- ----------------------------------------------------------------------------
-- 3. Indexes
--
-- Chosen for the three queries the AI features actually run, rather than one
-- index per column:
--   a) fetch open issues near a location/category as duplicate candidates;
--   b) list pending duplicate suggestions for the review queue;
--   c) filter the dashboard to reports awaiting safety review.
-- ----------------------------------------------------------------------------

-- (a) Candidate lookup. Partial index: resolved issues are never candidates,
-- so excluding them keeps the index small and the scan cheap.
create index if not exists issues_open_candidates_idx
  on public.issues (category, reported_at desc)
  where status <> 'Resolved';

create index if not exists issues_location_idx
  on public.issues using gin (to_tsvector('english', coalesce(location, '')));

-- (b) Review queue.
create index if not exists issue_relationships_pending_idx
  on public.issue_relationships (review_status, similarity_score desc)
  where review_status = 'pending';

create index if not exists issue_relationships_issue_idx
  on public.issue_relationships (issue_id);

create index if not exists issue_relationships_related_idx
  on public.issue_relationships (related_issue_id);

-- (c) Safety queue. Partial again: the flag is false for most rows.
create index if not exists issues_safety_review_idx
  on public.issues (reported_at desc)
  where requires_safety_review = true and safety_reviewed_at is null;

-- (d) Spam queue: only rows worth an admin's closer look.
create index if not exists issues_spam_review_idx
  on public.issues (reported_at desc)
  where ai_spam_suspicion in ('elevated', 'high');

-- Analytics: hotspot grouping and resolution-time reporting.
create index if not exists issues_analytics_idx
  on public.issues (category, status, reported_at desc);


-- ----------------------------------------------------------------------------
-- 4. Row Level Security
--
-- The principle: a student may see that their report has a suggested category
-- and whether a duplicate was found, because that is their own data. Only
-- admins may browse the full duplicate queue across the campus, because that
-- exposes other students' reports. Authorities are deliberately excluded: they
-- see only approved complaints for their own department, never the review queue.
--
-- These policies assume Member 3's base schema provides:
--   - public.profiles(id uuid primary key, role text, department text)
--     with role in ('student', 'admin', 'authority')
--   - public.issues(id, reporter_id uuid, ...)
-- Adjust the column names here if the base schema used different ones.
-- ----------------------------------------------------------------------------

alter table public.issue_relationships enable row level security;

-- Helper: is the current user an admin? Written as a function so the policies
-- below stay readable and there is one place to change the role list.
create or replace function public.is_admin ()
  returns boolean
  language sql
  stable
  security definer
  set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where profiles.id = auth.uid ()
      and profiles.role = 'admin'
  );
$$;

comment on function public.is_admin is
  'True when the calling user has the admin role. Used by RLS policies on AI tables.';

do $$
begin
  -- Admins can see the whole duplicate queue.
  if not exists (
    select 1 from pg_policies
    where tablename = 'issue_relationships' and policyname = 'admin_read_all_relationships'
  ) then
    create policy admin_read_all_relationships
      on public.issue_relationships for select
      using (public.is_admin ());
  end if;

  -- A reporter can see suggestions that involve their own report.
  if not exists (
    select 1 from pg_policies
    where tablename = 'issue_relationships' and policyname = 'reporter_read_own_relationships'
  ) then
    create policy reporter_read_own_relationships
      on public.issue_relationships for select
      using (
        exists (
          select 1 from public.issues
          where issues.id = issue_relationships.issue_id
            and issues.reporter_id = auth.uid ()
        )
      );
  end if;

  -- Only admins may record a review decision. There is deliberately no policy
  -- allowing a student to confirm a duplicate: that is an administrative act.
  if not exists (
    select 1 from pg_policies
    where tablename = 'issue_relationships' and policyname = 'admin_update_relationships'
  ) then
    create policy admin_update_relationships
      on public.issue_relationships for update
      using (public.is_admin ())
      with check (public.is_admin ());
  end if;
end $$;

-- Note on INSERT: duplicate suggestions are written by the server using the
-- service-role key from inside an API route, which bypasses RLS. No client-
-- facing insert policy is created on purpose - a browser must not be able to
-- fabricate a duplicate link.


-- ----------------------------------------------------------------------------
-- 5. Guard: the AI must never clear a safety flag
--
-- Belt and braces. The application already enforces this, but the application
-- is the layer most likely to be changed in a hurry at 2 a.m. during a
-- hackathon, so the rule is also expressed where it cannot be bypassed: the
-- flag may only go from true to false together with a recorded human reviewer.
-- ----------------------------------------------------------------------------

create or replace function public.enforce_safety_review ()
  returns trigger
  language plpgsql
as $$
begin
  if old.requires_safety_review = true
     and new.requires_safety_review = false
     and new.safety_reviewed_by is null then
    raise exception
      'A safety review flag can only be cleared by a human reviewer (safety_reviewed_by must be set).';
  end if;
  return new;
end $$;

drop trigger if exists issues_enforce_safety_review on public.issues;

create trigger issues_enforce_safety_review
  before update on public.issues
  for each row
  execute function public.enforce_safety_review ();


-- ----------------------------------------------------------------------------
-- 6. Convenience view for the admin duplicate-review queue
--
-- Saves Member 2 writing a four-way join in the dashboard. Reads inherit the
-- RLS policies of the underlying tables.
-- ----------------------------------------------------------------------------

create or replace view public.duplicate_review_queue as
select
  r.id as relationship_id,
  r.similarity_score,
  r.verdict,
  r.signals,
  r.do_not_auto_merge,
  r.created_at as detected_at,
  new_issue.id as new_issue_id,
  new_issue.title as new_issue_title,
  new_issue.location as new_issue_location,
  new_issue.reported_at as new_issue_reported_at,
  main_issue.id as main_issue_id,
  main_issue.title as main_issue_title,
  main_issue.location as main_issue_location,
  main_issue.status as main_issue_status
from public.issue_relationships r
join public.issues new_issue on new_issue.id = r.issue_id
join public.issues main_issue on main_issue.id = r.related_issue_id
where r.review_status = 'pending'
order by r.similarity_score desc;

comment on view public.duplicate_review_queue is
  'Pending duplicate suggestions with both issues joined, ordered strongest first. For the admin review screen.';
