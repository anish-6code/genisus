-- ============================================================================
-- CampusFix - REFERENCE row-level security for the three dashboards
--
-- STATUS: reference only, NOT executed. There is no Postgres in the environment
-- this module was built in, so this file has not been run against a database.
-- It is written to mirror src/lib/workflow/rules.ts, which IS tested, so that
-- Member 3 has something concrete to adapt rather than starting from a blank
-- page. Treat it as a checked-by-reading draft: run it on a scratch Supabase
-- project first and use tests/workflow.test.ts as the list of behaviours to
-- confirm.
--
-- Owner: Member 3 (RLS and department-level access are their responsibility).
--
-- COLUMN NAMES ARE ASSUMPTIONS. Change them here if the base schema differs:
--   issues.reporter_id          uuid  -> profiles.id
--   issues.verification_status  text  Pending Review | Approved | Rejected
--                                     | Clarification Requested
--   issues.status               text  Reported | Assigned | In Progress | Resolved
--   issues.department           text  one of the seven department names
--   issues.resolution_note      text
--   profiles.role               text  student | admin | authority
--   profiles.department         text  set for authorities only
--
-- The rule that matters most:
--   An authority's department comes from THEIR PROFILE ROW, read by the
--   database. It is never a value taken from the request, so editing a request
--   cannot move an authority into another department's complaints.
-- ============================================================================

alter table public.issues
  add column if not exists verification_status text not null default 'Pending Review',
  add column if not exists verification_note text,
  add column if not exists verified_by uuid references public.profiles (id),
  add column if not exists verified_at timestamptz,
  add column if not exists resolution_note text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'issues_verification_check') then
    alter table public.issues add constraint issues_verification_check
      check (verification_status in
        ('Pending Review', 'Approved', 'Rejected', 'Clarification Requested'));
  end if;
end $$;


-- ----------------------------------------------------------------------------
-- Helpers. security definer + fixed search_path, so a policy can read the
-- caller's own profile without that read being blocked by the profile's RLS.
-- ----------------------------------------------------------------------------

create or replace function public.current_role_name ()
  returns text language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid () $$;

create or replace function public.current_department ()
  returns text language sql stable security definer set search_path = public
as $$ select department from public.profiles where id = auth.uid () $$;


-- ----------------------------------------------------------------------------
-- SELECT: who can see which complaint
--   student   -> their own
--   admin     -> all
--   authority -> approved AND assigned to their own department
-- ----------------------------------------------------------------------------

alter table public.issues enable row level security;

drop policy if exists issues_select_student on public.issues;
create policy issues_select_student on public.issues for select
  using (reporter_id = auth.uid ());

drop policy if exists issues_select_admin on public.issues;
create policy issues_select_admin on public.issues for select
  using (public.current_role_name () = 'admin');

drop policy if exists issues_select_authority on public.issues;
create policy issues_select_authority on public.issues for select
  using (
    public.current_role_name () = 'authority'
    and public.current_department () is not null
    and verification_status = 'Approved'
    and department = public.current_department ()
  );


-- ----------------------------------------------------------------------------
-- INSERT: students only, and only as themselves, always starting pending.
-- The AI columns are filled by the server (service role) after insert, so a
-- browser cannot forge a suggestion either.
-- ----------------------------------------------------------------------------

drop policy if exists issues_insert_student on public.issues;
create policy issues_insert_student on public.issues for insert
  with check (
    public.current_role_name () = 'student'
    and reporter_id = auth.uid ()
    and verification_status = 'Pending Review'
    and status = 'Reported'
    and department is null
  );


-- ----------------------------------------------------------------------------
-- UPDATE: three narrow policies, then a trigger that pins down WHICH columns
-- each role may touch. RLS decides which rows; it cannot restrict columns, so
-- the trigger is what stops, say, an authority editing `department`.
-- ----------------------------------------------------------------------------

drop policy if exists issues_update_admin on public.issues;
create policy issues_update_admin on public.issues for update
  using (public.current_role_name () = 'admin')
  with check (public.current_role_name () = 'admin');

drop policy if exists issues_update_authority on public.issues;
create policy issues_update_authority on public.issues for update
  using (
    public.current_role_name () = 'authority'
    and verification_status = 'Approved'
    and department = public.current_department ()
  )
  with check (
    public.current_role_name () = 'authority'
    and department = public.current_department ()
  );

drop policy if exists issues_update_student on public.issues;
create policy issues_update_student on public.issues for update
  using (
    reporter_id = auth.uid ()
    and verification_status = 'Clarification Requested'
  )
  with check (reporter_id = auth.uid ());


create or replace function public.enforce_issue_workflow ()
  returns trigger language plpgsql security definer set search_path = public
as $$
declare
  actor_role text := public.current_role_name ();
  forward_ok boolean;
begin
  -- Server-side jobs using the service role have no auth.uid (); let them
  -- through. Every browser request has one.
  if auth.uid () is null then
    return new;
  end if;

  if actor_role = 'authority' then
    -- An authority may change work status and the resolution note, nothing else.
    if new.department is distinct from old.department
       or new.verification_status is distinct from old.verification_status
       or new.reporter_id is distinct from old.reporter_id
       or new.title is distinct from old.title
       or new.description is distinct from old.description
       or new.priority is distinct from old.priority
       or new.category is distinct from old.category then
      raise exception 'Authorities can only update status and the resolution note.';
    end if;

    if new.status is distinct from old.status then
      forward_ok := (old.status = 'Assigned' and new.status = 'In Progress')
                 or (old.status = 'In Progress' and new.status = 'Resolved');
      if not forward_ok then
        raise exception 'Status can only advance Assigned -> In Progress -> Resolved.';
      end if;
      if new.status = 'Resolved' and coalesce (trim (new.resolution_note), '') = '' then
        raise exception 'A resolution note is required to mark a complaint Resolved.';
      end if;
    end if;

  elsif actor_role = 'admin' then
    -- Admins decide verification and assignment; they do not move work status
    -- except through assignment (Reported -> Assigned).
    if new.status is distinct from old.status
       and not (old.status in ('Reported', 'Assigned') and new.status = 'Assigned') then
      raise exception 'Only the assigned authority can move work status.';
    end if;
    if new.department is not null
       and new.department is distinct from old.department
       and new.verification_status <> 'Approved' then
      raise exception 'Only approved complaints can be assigned to a department.';
    end if;
    if new.verification_status is distinct from old.verification_status then
      if old.verification_status not in ('Pending Review', 'Clarification Requested') then
        raise exception 'This complaint has already been verified.';
      end if;
      if new.verification_status in ('Rejected', 'Clarification Requested')
         and coalesce (trim (new.verification_note), '') = '' then
        raise exception 'A note is required for this decision.';
      end if;
      new.verified_by := auth.uid ();
      new.verified_at := now ();
    end if;

  elsif actor_role = 'student' then
    -- A student may only amend the description after clarification was asked,
    -- which sends it back to the admin's queue.
    if new.verification_status is distinct from 'Pending Review'
       or new.department is distinct from old.department
       or new.status is distinct from old.status then
      raise exception 'Students can only edit the description when clarification is requested.';
    end if;

  else
    raise exception 'Not allowed.';
  end if;

  return new;
end $$;

drop trigger if exists issues_enforce_workflow on public.issues;
create trigger issues_enforce_workflow
  before update on public.issues
  for each row execute function public.enforce_issue_workflow ();


-- ----------------------------------------------------------------------------
-- Manual checks to run after applying (as three real test users):
--   student   select * from issues            -> only their own rows
--   authority select * from issues            -> only approved rows for their dept
--   authority update issues set department='Electrical Maintenance' where ...
--                                              -> ERROR (trigger)
--   authority update issues set status='Resolved' (from Assigned)
--                                              -> ERROR (skips a step)
--   admin     update issues set status='In Progress' ...
--                                              -> ERROR (authority only)
-- These are the same cases tests/workflow.test.ts asserts against the rules.
-- ----------------------------------------------------------------------------
