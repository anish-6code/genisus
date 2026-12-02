-- ============================================================================
-- CampusFix - demo seed data
--
-- GENERATED FILE. Do not edit by hand.
-- Requires 01_ai_schema_additions.sql and 03_reference_rls.sql (verification columns).
--   Regenerate: npx tsx scripts/seed-demo.ts > supabase/02_demo_seed.sql
--
-- The ai_* columns below were produced by actually running the AI module
-- (version 1.1.0) over these reports, so the seeded suggestions match what
-- the live engines produce. Regenerate after changing any weight or lexicon.
--
-- EVERY ROW IS SAMPLE DATA, written to exercise the dashboard. None of it is a
-- real complaint from any campus, and each description is prefixed
-- "[SAMPLE DATA]" so it cannot be mistaken for one.
--
-- Timestamps are relative to now(), so trends and aging alerts look sensible
-- whenever this runs.
-- ============================================================================

begin;

-- Demo accounts. Insert into profiles only; auth.users is managed by Supabase
-- Auth, so create the matching sign-ins through the dashboard or the admin API
-- if you want to log in as these users.
insert into public.profiles (id, full_name, role, department)
values
  ('0000b0f0-0000-4000-8000-000000000001', 'Sample Student A', 'student', null),
  ('0000b0f0-0000-4000-8000-000000000002', 'Sample Student B', 'student', null),
  ('0000b0f0-0000-4000-8000-000000000003', 'Sample Student C', 'student', null),
  ('0000b0f0-0000-4000-8000-000000000004', 'Sample Student D', 'student', null),
  ('0000b0f0-0000-4000-8000-0000000000a1', 'Sample Admin', 'admin', null),
  ('0000b0f0-0000-4000-8000-0000000000c1', 'Sample Plumbing Authority', 'authority', 'Plumbing and Water Supply'),
  ('0000b0f0-0000-4000-8000-0000000000c2', 'Sample Electrical Authority', 'authority', 'Electrical Maintenance')
on conflict (id) do nothing;


-- Issues ---------------------------------------------------------------------

insert into public.issues (
  id, title, description, location, category, priority, status,
  reporter_id, department, reported_at, resolved_at,
  ai_suggested_category, ai_category_confidence,
  ai_suggested_priority, ai_priority_score,
  ai_suggested_department, ai_engine, ai_module_version, ai_analyzed_at,
  ai_severity_score, ai_safety_score, ai_urgency_score, ai_frequency_score,
  ai_spam_suspicion, ai_spam_score,
  ai_explanation, requires_safety_review,
  verification_status, verified_by, verified_at, resolution_note
) values (
  '0000a1f0-0000-4000-8000-000000000001',
  'Projector not working in AB1 204',
  '[SAMPLE DATA] the projector in room 204 is not turning on. faculty could not take the class properly today',
  'AB1 Block, Room 204',
  'Classroom Equipment',
  'High',
  'Resolved',
  '0000b0f0-0000-4000-8000-000000000004',
  'Lab and Equipment Support',
  now() - interval '240 hours',
  now() - interval '216 hours',
  'Classroom Equipment',
  0.934,
  'High',
  38.3,
  'Lab and Equipment Support',
  'rules',
  '1.1.0',
  now() - interval '240 hours',
  22,
  0,
  91,
  0,
  'none',
  0,
  '{"category":{"reasons":[{"code":"LEXICON_MATCH","message":"Report mentions \"projector\", which maps to Classroom Equipment.","impact":11.314,"evidence":["projector"]}],"alternatives":[]},"priority":{"factors":[{"key":"activityDisruption","label":"Disruption to campus activities","value":0.85,"weight":0.24,"contribution":20.4,"reasons":[{"code":"ACTIVITY_DISRUPTION","message":"A class could not be taken (\"could not take the class\").","impact":20.4,"evidence":["could not take the class"]}]},{"key":"peopleAffected","label":"People affected","value":0.55,"weight":0.18,"contribution":9.9,"reasons":[]},{"key":"timeElapsed","label":"Time since reported","value":1,"weight":0.08,"contribution":8,"reasons":[{"code":"AGED_REPORT","message":"Reported 10 days ago and still open.","impact":8}]},{"key":"safetyRisk","label":"Safety risk","value":0,"weight":0.32,"contribution":0,"reasons":[]},{"key":"recurrence","label":"Recurring problem","value":0,"weight":0.11,"contribution":0,"reasons":[]},{"key":"corroboration","label":"Confirmed by others","value":0,"weight":0.07,"contribution":0,"reasons":[]}],"reasons":[{"code":"ACTIVITY_DISRUPTION","message":"A class could not be taken (\"could not take the class\").","impact":20.4,"evidence":["could not take the class"]},{"code":"AGED_REPORT","message":"Reported 10 days ago and still open.","impact":8}],"safetyFloorApplied":null},"department":{"reasons":[{"code":"CATEGORY_DEFAULT","message":"Classroom Equipment issues are handled by Lab and Equipment Support by default.","impact":1}]},"scores":{"severity":{"score":22,"reasons":[{"code":"LIMITED_IMPACT","message":"No hazard wording was found and the report describes a limited area.","impact":0}]},"safetyRisk":{"score":0,"reasons":[{"code":"NO_HAZARD_DETECTED","message":"No hazard wording was found in the report.","impact":0}]},"urgency":{"score":91,"reasons":[{"code":"ACTIVITY_DISRUPTION","message":"A class could not be taken (\"could not take the class\").","impact":20.4,"evidence":["could not take the class"]},{"code":"AGED_REPORT","message":"Reported 10 days ago and still open.","impact":8}]},"frequency":{"score":0,"reasons":[{"code":"FIRST_REPORT","message":"No earlier complaint about this problem at this location.","impact":0}]}},"frequency":{"similarCount":0,"last7Days":0,"last30Days":0,"unresolvedCount":0,"relatedIssueIds":[],"score":0,"reasons":[{"code":"FIRST_REPORT","message":"No earlier complaint about this problem at this location.","impact":0}]},"spam":{"suspicion":"none","score":0,"flags":[],"requiresAdminAttention":false,"autoReject":false,"note":"Advisory only. A flagged report is still submitted and shown to the admin; nothing is rejected automatically."},"summary":"Classified as Classroom Equipment and recommended High priority (score 38.3/100), routed to Lab and Equipment Support. A class could not be taken (\"could not take the class\")."}'::jsonb,
  false,
  'Approved',
  '0000b0f0-0000-4000-8000-0000000000a1',
  now() - interval '239.5 hours',
  '[SAMPLE DATA] Simulated repair completed and verified.'
)
on conflict (id) do nothing;

insert into public.issues (
  id, title, description, location, category, priority, status,
  reporter_id, department, reported_at, resolved_at,
  ai_suggested_category, ai_category_confidence,
  ai_suggested_priority, ai_priority_score,
  ai_suggested_department, ai_engine, ai_module_version, ai_analyzed_at,
  ai_severity_score, ai_safety_score, ai_urgency_score, ai_frequency_score,
  ai_spam_suspicion, ai_spam_score,
  ai_explanation, requires_safety_review,
  verification_status, verified_by, verified_at, resolution_note
) values (
  '0000a1f0-0000-4000-8000-000000000002',
  'Washroom not cleaned in AB3',
  '[SAMPLE DATA] the washroom on the third floor has not been cleaned for two days. there is a foul smell and the floor is dirty',
  'AB3 Block, 3rd Floor Washroom',
  'Cleanliness and Hygiene',
  'Medium',
  'Assigned',
  '0000b0f0-0000-4000-8000-000000000003',
  'Housekeeping and Sanitation',
  now() - interval '120 hours',
  null,
  'Cleanliness and Hygiene',
  0.98,
  'Medium',
  21.5,
  'Housekeeping and Sanitation',
  'rules',
  '1.1.0',
  now() - interval '120 hours',
  30,
  0,
  40,
  0,
  'none',
  0,
  '{"category":{"reasons":[{"code":"LEXICON_MATCH","message":"Report mentions \"washroom not cleaned\", \"not cleaned\", \"foul smell\", \"dirty\", which maps to Cleanliness and Hygiene.","impact":18.08,"evidence":["washroom not cleaned","not cleaned","foul smell","dirty"]}],"alternatives":[]},"priority":{"factors":[{"key":"peopleAffected","label":"People affected","value":0.75,"weight":0.18,"contribution":13.5,"reasons":[{"code":"HIGH_FOOTFALL_LOCATION","message":"Washroom is a high-traffic location.","impact":13.5,"evidence":["washroom"]}]},{"key":"timeElapsed","label":"Time since reported","value":1,"weight":0.08,"contribution":8,"reasons":[{"code":"AGED_REPORT","message":"Reported 5 days ago and still open.","impact":8}]},{"key":"safetyRisk","label":"Safety risk","value":0,"weight":0.32,"contribution":0,"reasons":[]},{"key":"activityDisruption","label":"Disruption to campus activities","value":0,"weight":0.24,"contribution":0,"reasons":[]},{"key":"recurrence","label":"Recurring problem","value":0,"weight":0.11,"contribution":0,"reasons":[]},{"key":"corroboration","label":"Confirmed by others","value":0,"weight":0.07,"contribution":0,"reasons":[]}],"reasons":[{"code":"HIGH_FOOTFALL_LOCATION","message":"Washroom is a high-traffic location.","impact":13.5,"evidence":["washroom"]},{"code":"AGED_REPORT","message":"Reported 5 days ago and still open.","impact":8}],"safetyFloorApplied":null},"department":{"reasons":[{"code":"CATEGORY_DEFAULT","message":"Cleanliness and Hygiene issues are handled by Housekeeping and Sanitation by default.","impact":1}]},"scores":{"severity":{"score":30,"reasons":[{"code":"HIGH_FOOTFALL_LOCATION","message":"Washroom is a high-traffic location.","impact":13.5,"evidence":["washroom"]}]},"safetyRisk":{"score":0,"reasons":[{"code":"NO_HAZARD_DETECTED","message":"No hazard wording was found in the report.","impact":0}]},"urgency":{"score":40,"reasons":[{"code":"AGED_REPORT","message":"Reported 5 days ago and still open.","impact":8}]},"frequency":{"score":0,"reasons":[{"code":"FIRST_REPORT","message":"No earlier complaint about this problem at this location.","impact":0}]}},"frequency":{"similarCount":0,"last7Days":0,"last30Days":0,"unresolvedCount":0,"relatedIssueIds":[],"score":0,"reasons":[{"code":"FIRST_REPORT","message":"No earlier complaint about this problem at this location.","impact":0}]},"spam":{"suspicion":"none","score":0,"flags":[],"requiresAdminAttention":false,"autoReject":false,"note":"Advisory only. A flagged report is still submitted and shown to the admin; nothing is rejected automatically."},"summary":"Classified as Cleanliness and Hygiene and recommended Medium priority (score 21.5/100), routed to Housekeeping and Sanitation. Washroom is a high-traffic location."}'::jsonb,
  false,
  'Approved',
  '0000b0f0-0000-4000-8000-0000000000a1',
  now() - interval '119.5 hours',
  null
)
on conflict (id) do nothing;

insert into public.issues (
  id, title, description, location, category, priority, status,
  reporter_id, department, reported_at, resolved_at,
  ai_suggested_category, ai_category_confidence,
  ai_suggested_priority, ai_priority_score,
  ai_suggested_department, ai_engine, ai_module_version, ai_analyzed_at,
  ai_severity_score, ai_safety_score, ai_urgency_score, ai_frequency_score,
  ai_spam_suspicion, ai_spam_score,
  ai_explanation, requires_safety_review,
  verification_status, verified_by, verified_at, resolution_note
) values (
  '0000a1f0-0000-4000-8000-000000000003',
  'Projector again not working in AB1 204',
  '[SAMPLE DATA] projector in room 204 stopped working again, this is the third time this month',
  'AB1 Block, Room 204',
  'Classroom Equipment',
  'Medium',
  'Resolved',
  '0000b0f0-0000-4000-8000-000000000001',
  'Lab and Equipment Support',
  now() - interval '96 hours',
  now() - interval '72 hours',
  'Classroom Equipment',
  0.934,
  'Medium',
  23.95,
  'Lab and Equipment Support',
  'rules',
  '1.1.0',
  now() - interval '96 hours',
  22,
  0,
  40,
  28.3,
  'none',
  0,
  '{"category":{"reasons":[{"code":"LEXICON_MATCH","message":"Report mentions \"projector\", which maps to Classroom Equipment.","impact":11.314,"evidence":["projector"]}],"alternatives":[]},"priority":{"factors":[{"key":"peopleAffected","label":"People affected","value":0.55,"weight":0.18,"contribution":9.9,"reasons":[]},{"key":"timeElapsed","label":"Time since reported","value":1,"weight":0.08,"contribution":8,"reasons":[{"code":"AGED_REPORT","message":"Reported 4 days ago and still open.","impact":8}]},{"key":"recurrence","label":"Recurring problem","value":0.55,"weight":0.11,"contribution":6.05,"reasons":[{"code":"REPORTER_SAYS_RECURRING","message":"Reporter indicates this is a repeat problem (\"again\").","impact":6.1,"evidence":["again"]},{"code":"HISTORY_AT_LOCATION","message":"1 earlier report of the same kind at this location.","impact":3.7}]},{"key":"safetyRisk","label":"Safety risk","value":0,"weight":0.32,"contribution":0,"reasons":[]},{"key":"activityDisruption","label":"Disruption to campus activities","value":0,"weight":0.24,"contribution":0,"reasons":[]},{"key":"corroboration","label":"Confirmed by others","value":0,"weight":0.07,"contribution":0,"reasons":[]}],"reasons":[{"code":"AGED_REPORT","message":"Reported 4 days ago and still open.","impact":8},{"code":"REPORTER_SAYS_RECURRING","message":"Reporter indicates this is a repeat problem (\"again\").","impact":6.1,"evidence":["again"]},{"code":"HISTORY_AT_LOCATION","message":"1 earlier report of the same kind at this location.","impact":3.7}],"safetyFloorApplied":null},"department":{"reasons":[{"code":"CATEGORY_DEFAULT","message":"Classroom Equipment issues are handled by Lab and Equipment Support by default.","impact":1}]},"scores":{"severity":{"score":22,"reasons":[{"code":"LIMITED_IMPACT","message":"No hazard wording was found and the report describes a limited area.","impact":0}]},"safetyRisk":{"score":0,"reasons":[{"code":"NO_HAZARD_DETECTED","message":"No hazard wording was found in the report.","impact":0}]},"urgency":{"score":40,"reasons":[{"code":"AGED_REPORT","message":"Reported 4 days ago and still open.","impact":8}]},"frequency":{"score":28.3,"reasons":[{"code":"SIMILAR_COMPLAINTS","message":"1 earlier complaint about the same problem at this location in the last 60 days.","impact":28.3},{"code":"FIXED_BEFORE","message":"1 was marked resolved before, yet the problem came back - the earlier fix may not have addressed the cause.","impact":5}]}},"frequency":{"similarCount":1,"last7Days":0,"last30Days":1,"unresolvedCount":0,"relatedIssueIds":["0000a1f0-0000-4000-8000-000000000001"],"score":28.3,"reasons":[{"code":"SIMILAR_COMPLAINTS","message":"1 earlier complaint about the same problem at this location in the last 60 days.","impact":28.3},{"code":"FIXED_BEFORE","message":"1 was marked resolved before, yet the problem came back - the earlier fix may not have addressed the cause.","impact":5}]},"spam":{"suspicion":"none","score":0,"flags":[],"requiresAdminAttention":false,"autoReject":false,"note":"Advisory only. A flagged report is still submitted and shown to the admin; nothing is rejected automatically."},"summary":"Classified as Classroom Equipment and recommended Medium priority (score 24/100), routed to Lab and Equipment Support. Reported 4 days ago and still open. Checked against 1 open report; no duplicate found."}'::jsonb,
  false,
  'Approved',
  '0000b0f0-0000-4000-8000-0000000000a1',
  now() - interval '95.5 hours',
  '[SAMPLE DATA] Simulated repair completed and verified.'
)
on conflict (id) do nothing;

insert into public.issues (
  id, title, description, location, category, priority, status,
  reporter_id, department, reported_at, resolved_at,
  ai_suggested_category, ai_category_confidence,
  ai_suggested_priority, ai_priority_score,
  ai_suggested_department, ai_engine, ai_module_version, ai_analyzed_at,
  ai_severity_score, ai_safety_score, ai_urgency_score, ai_frequency_score,
  ai_spam_suspicion, ai_spam_score,
  ai_explanation, requires_safety_review,
  verification_status, verified_by, verified_at, resolution_note
) values (
  '0000a1f0-0000-4000-8000-000000000004',
  'Fan not working in classroom',
  '[SAMPLE DATA] ceiling fan in class room is not working since last week. room becomes very hot during afternoon classes',
  'AB3 Block, Room 102',
  'Electrical',
  'Medium',
  'Resolved',
  '0000b0f0-0000-4000-8000-000000000003',
  'Civil and Infrastructure',
  now() - interval '48 hours',
  now() - interval '12 hours',
  'Electrical',
  0.957,
  'Medium',
  32,
  'Civil and Infrastructure',
  'rules',
  '1.1.0',
  now() - interval '48 hours',
  24,
  0,
  73,
  0,
  'none',
  0,
  '{"category":{"reasons":[{"code":"LEXICON_MATCH","message":"Report mentions \"fan not working\", \"fan\", \"ceiling fan\", which maps to Electrical.","impact":13.79,"evidence":["fan not working","fan","ceiling fan"]}],"alternatives":[]},"priority":{"factors":[{"key":"activityDisruption","label":"Disruption to campus activities","value":0.55,"weight":0.24,"contribution":13.2,"reasons":[{"code":"ACTIVITY_DISRUPTION","message":"Affects scheduled classes (\"classes\").","impact":13.2,"evidence":["classes"]}]},{"key":"peopleAffected","label":"People affected","value":0.6,"weight":0.18,"contribution":10.8,"reasons":[{"code":"HIGH_FOOTFALL_LOCATION","message":"Classroom is a high-traffic location.","impact":10.8,"evidence":["classroom"]}]},{"key":"timeElapsed","label":"Time since reported","value":1,"weight":0.08,"contribution":8,"reasons":[{"code":"FAULT_ONGOING","message":"The reporter says the problem has existed for a week (about 7 days).","impact":8,"evidence":["for a week"]}]},{"key":"safetyRisk","label":"Safety risk","value":0,"weight":0.32,"contribution":0,"reasons":[]},{"key":"recurrence","label":"Recurring problem","value":0,"weight":0.11,"contribution":0,"reasons":[]},{"key":"corroboration","label":"Confirmed by others","value":0,"weight":0.07,"contribution":0,"reasons":[]}],"reasons":[{"code":"ACTIVITY_DISRUPTION","message":"Affects scheduled classes (\"classes\").","impact":13.2,"evidence":["classes"]},{"code":"HIGH_FOOTFALL_LOCATION","message":"Classroom is a high-traffic location.","impact":10.8,"evidence":["classroom"]},{"code":"FAULT_ONGOING","message":"The reporter says the problem has existed for a week (about 7 days).","impact":8,"evidence":["for a week"]}],"safetyFloorApplied":null},"department":{"reasons":[{"code":"CATEGORY_DEFAULT","message":"Electrical issues are handled by Electrical Maintenance by default.","impact":1},{"code":"KEYWORD_OVERRIDE","message":"Routed to Civil and Infrastructure instead: civil or structural element named (\"ceiling\").","impact":2,"evidence":["ceiling"]}]},"scores":{"severity":{"score":24,"reasons":[{"code":"HIGH_FOOTFALL_LOCATION","message":"Classroom is a high-traffic location.","impact":10.8,"evidence":["classroom"]}]},"safetyRisk":{"score":0,"reasons":[{"code":"NO_HAZARD_DETECTED","message":"No hazard wording was found in the report.","impact":0}]},"urgency":{"score":73,"reasons":[{"code":"ACTIVITY_DISRUPTION","message":"Affects scheduled classes (\"classes\").","impact":13.2,"evidence":["classes"]},{"code":"FAULT_ONGOING","message":"The reporter says the problem has existed for a week (about 7 days).","impact":8,"evidence":["for a week"]}]},"frequency":{"score":0,"reasons":[{"code":"FIRST_REPORT","message":"No earlier complaint about this problem at this location.","impact":0}]}},"frequency":{"similarCount":0,"last7Days":0,"last30Days":0,"unresolvedCount":0,"relatedIssueIds":[],"score":0,"reasons":[{"code":"FIRST_REPORT","message":"No earlier complaint about this problem at this location.","impact":0}]},"spam":{"suspicion":"none","score":0,"flags":[],"requiresAdminAttention":false,"autoReject":false,"note":"Advisory only. A flagged report is still submitted and shown to the admin; nothing is rejected automatically."},"summary":"Classified as Electrical and recommended Medium priority (score 32/100), routed to Civil and Infrastructure. Affects scheduled classes (\"classes\"). Checked against 1 open report; no duplicate found."}'::jsonb,
  false,
  'Approved',
  '0000b0f0-0000-4000-8000-0000000000a1',
  now() - interval '47.5 hours',
  '[SAMPLE DATA] Simulated repair completed and verified.'
)
on conflict (id) do nothing;

insert into public.issues (
  id, title, description, location, category, priority, status,
  reporter_id, department, reported_at, resolved_at,
  ai_suggested_category, ai_category_confidence,
  ai_suggested_priority, ai_priority_score,
  ai_suggested_department, ai_engine, ai_module_version, ai_analyzed_at,
  ai_severity_score, ai_safety_score, ai_urgency_score, ai_frequency_score,
  ai_spam_suspicion, ai_spam_score,
  ai_explanation, requires_safety_review,
  verification_status, verified_by, verified_at, resolution_note
) values (
  '0000a1f0-0000-4000-8000-000000000005',
  'Staircase railing broken in AB2',
  '[SAMPLE DATA] the handrail on the staircase between first and second floor is broken and loose. someone can fall while coming down in the crowd',
  'AB2 Block, Staircase',
  'Infrastructure',
  'High',
  'In Progress',
  '0000b0f0-0000-4000-8000-000000000001',
  'Civil and Infrastructure',
  now() - interval '30 hours',
  null,
  'Infrastructure',
  0.983,
  'High',
  41.53,
  'Civil and Infrastructure',
  'rules',
  '1.1.0',
  now() - interval '30 hours',
  76,
  80,
  16.7,
  0,
  'none',
  0,
  '{"category":{"reasons":[{"code":"LEXICON_MATCH","message":"Report mentions \"staircase\", \"railing\", \"handrail\", which maps to Infrastructure.","impact":19.195,"evidence":["staircase","railing","handrail"]}],"alternatives":[]},"priority":{"factors":[{"key":"safetyRisk","label":"Safety risk","value":0.8,"weight":0.32,"contribution":25.6,"reasons":[{"code":"SAFETY_HAZARD_TERM","message":"Report mentions \"railing broken\" - fall risk from broken railing.","impact":25.6,"evidence":["railing broken"]}]},{"key":"peopleAffected","label":"People affected","value":0.7,"weight":0.18,"contribution":12.6,"reasons":[{"code":"HIGH_FOOTFALL_LOCATION","message":"Staircase is a high-traffic location.","impact":12.6,"evidence":["staircase"]}]},{"key":"timeElapsed","label":"Time since reported","value":0.417,"weight":0.08,"contribution":3.33,"reasons":[{"code":"AGED_REPORT","message":"Reported 30 hours ago and still open.","impact":3.3}]},{"key":"activityDisruption","label":"Disruption to campus activities","value":0,"weight":0.24,"contribution":0,"reasons":[]},{"key":"recurrence","label":"Recurring problem","value":0,"weight":0.11,"contribution":0,"reasons":[]},{"key":"corroboration","label":"Confirmed by others","value":0,"weight":0.07,"contribution":0,"reasons":[]}],"reasons":[{"code":"HUMAN_REVIEW_REQUIRED","message":"Flagged for prompt human review. This recommendation must not be used to close or downgrade the report automatically.","impact":0},{"code":"SAFETY_HAZARD_TERM","message":"Report mentions \"railing broken\" - fall risk from broken railing.","impact":25.6,"evidence":["railing broken"]},{"code":"HIGH_FOOTFALL_LOCATION","message":"Staircase is a high-traffic location.","impact":12.6,"evidence":["staircase"]},{"code":"AGED_REPORT","message":"Reported 30 hours ago and still open.","impact":3.3}],"safetyFloorApplied":null},"department":{"reasons":[{"code":"CATEGORY_DEFAULT","message":"Infrastructure issues are handled by Civil and Infrastructure by default.","impact":1}]},"scores":{"severity":{"score":76,"reasons":[{"code":"SAFETY_HAZARD_TERM","message":"Report mentions \"railing broken\" - fall risk from broken railing.","impact":25.6,"evidence":["railing broken"]},{"code":"HIGH_FOOTFALL_LOCATION","message":"Staircase is a high-traffic location.","impact":12.6,"evidence":["staircase"]}]},"safetyRisk":{"score":80,"reasons":[{"code":"SAFETY_HAZARD_TERM","message":"Report mentions \"railing broken\" - fall risk from broken railing.","impact":25.6,"evidence":["railing broken"]}]},"urgency":{"score":16.7,"reasons":[{"code":"AGED_REPORT","message":"Reported 30 hours ago and still open.","impact":3.3}]},"frequency":{"score":0,"reasons":[{"code":"FIRST_REPORT","message":"No earlier complaint about this problem at this location.","impact":0}]}},"frequency":{"similarCount":0,"last7Days":0,"last30Days":0,"unresolvedCount":0,"relatedIssueIds":[],"score":0,"reasons":[{"code":"FIRST_REPORT","message":"No earlier complaint about this problem at this location.","impact":0}]},"spam":{"suspicion":"none","score":0,"flags":[],"requiresAdminAttention":false,"autoReject":false,"note":"Advisory only. A flagged report is still submitted and shown to the admin; nothing is rejected automatically."},"summary":"Classified as Infrastructure and recommended High priority (score 41.5/100), routed to Civil and Infrastructure. Report mentions \"railing broken\" - fall risk from broken railing. This report mentions a possible safety hazard and is flagged for prompt human review. Checked against 1 open report; no duplicate found."}'::jsonb,
  true,
  'Approved',
  '0000b0f0-0000-4000-8000-0000000000a1',
  now() - interval '29.5 hours',
  null
)
on conflict (id) do nothing;

insert into public.issues (
  id, title, description, location, category, priority, status,
  reporter_id, department, reported_at, resolved_at,
  ai_suggested_category, ai_category_confidence,
  ai_suggested_priority, ai_priority_score,
  ai_suggested_department, ai_engine, ai_module_version, ai_analyzed_at,
  ai_severity_score, ai_safety_score, ai_urgency_score, ai_frequency_score,
  ai_spam_suspicion, ai_spam_score,
  ai_explanation, requires_safety_review,
  verification_status, verified_by, verified_at, resolution_note
) values (
  '0000a1f0-0000-4000-8000-000000000006',
  'Projector in AB1 204 showing no signal',
  '[SAMPLE DATA] the hdmi cable of the projector is loose and shows no signal, class is going on right now',
  'AB1 Block, Room 204',
  'Classroom Equipment',
  'High',
  'In Progress',
  '0000b0f0-0000-4000-8000-000000000002',
  'Lab and Equipment Support',
  now() - interval '20 hours',
  null,
  'Classroom Equipment',
  0.96,
  'High',
  41.05,
  'Lab and Equipment Support',
  'rules',
  '1.1.0',
  now() - interval '20 hours',
  22,
  0,
  65.1,
  48.7,
  'none',
  0,
  '{"category":{"reasons":[{"code":"LEXICON_MATCH","message":"Report mentions \"projector\", \"hdmi\", which maps to Classroom Equipment.","impact":15.064,"evidence":["projector","hdmi"]}],"alternatives":[{"category":"Internet and Connectivity","confidence":0.449}]},"priority":{"factors":[{"key":"activityDisruption","label":"Disruption to campus activities","value":0.9,"weight":0.24,"contribution":21.6,"reasons":[{"code":"ACTIVITY_DISRUPTION","message":"Class in progress (\"class is going on\").","impact":21.6,"evidence":["class is going on"]}]},{"key":"peopleAffected","label":"People affected","value":0.55,"weight":0.18,"contribution":9.9,"reasons":[]},{"key":"recurrence","label":"Recurring problem","value":0.667,"weight":0.11,"contribution":7.33,"reasons":[{"code":"HISTORY_AT_LOCATION","message":"2 earlier reports of the same kind at this location.","impact":7.3}]},{"key":"timeElapsed","label":"Time since reported","value":0.278,"weight":0.08,"contribution":2.22,"reasons":[]},{"key":"safetyRisk","label":"Safety risk","value":0,"weight":0.32,"contribution":0,"reasons":[]},{"key":"corroboration","label":"Confirmed by others","value":0,"weight":0.07,"contribution":0,"reasons":[]}],"reasons":[{"code":"ACTIVITY_DISRUPTION","message":"Class in progress (\"class is going on\").","impact":21.6,"evidence":["class is going on"]},{"code":"HISTORY_AT_LOCATION","message":"2 earlier reports of the same kind at this location.","impact":7.3}],"safetyFloorApplied":null},"department":{"reasons":[{"code":"CATEGORY_DEFAULT","message":"Classroom Equipment issues are handled by Lab and Equipment Support by default.","impact":1}]},"scores":{"severity":{"score":22,"reasons":[{"code":"LIMITED_IMPACT","message":"No hazard wording was found and the report describes a limited area.","impact":0}]},"safetyRisk":{"score":0,"reasons":[{"code":"NO_HAZARD_DETECTED","message":"No hazard wording was found in the report.","impact":0}]},"urgency":{"score":65.1,"reasons":[{"code":"ACTIVITY_DISRUPTION","message":"Class in progress (\"class is going on\").","impact":21.6,"evidence":["class is going on"]}]},"frequency":{"score":48.7,"reasons":[{"code":"SIMILAR_COMPLAINTS","message":"2 earlier complaints about the same problem at this location in the last 60 days.","impact":48.7},{"code":"FIXED_BEFORE","message":"2 were marked resolved before, yet the problem came back - the earlier fix may not have addressed the cause.","impact":10}]}},"frequency":{"similarCount":2,"last7Days":1,"last30Days":2,"unresolvedCount":0,"relatedIssueIds":["0000a1f0-0000-4000-8000-000000000003","0000a1f0-0000-4000-8000-000000000001"],"score":48.7,"reasons":[{"code":"SIMILAR_COMPLAINTS","message":"2 earlier complaints about the same problem at this location in the last 60 days.","impact":48.7},{"code":"FIXED_BEFORE","message":"2 were marked resolved before, yet the problem came back - the earlier fix may not have addressed the cause.","impact":10}]},"spam":{"suspicion":"none","score":0,"flags":[],"requiresAdminAttention":false,"autoReject":false,"note":"Advisory only. A flagged report is still submitted and shown to the admin; nothing is rejected automatically."},"summary":"Classified as Classroom Equipment and recommended High priority (score 41.1/100), routed to Lab and Equipment Support. Class in progress (\"class is going on\"). Checked against 2 open reports; no duplicate found."}'::jsonb,
  false,
  'Approved',
  '0000b0f0-0000-4000-8000-0000000000a1',
  now() - interval '19.5 hours',
  null
)
on conflict (id) do nothing;

insert into public.issues (
  id, title, description, location, category, priority, status,
  reporter_id, department, reported_at, resolved_at,
  ai_suggested_category, ai_category_confidence,
  ai_suggested_priority, ai_priority_score,
  ai_suggested_department, ai_engine, ai_module_version, ai_analyzed_at,
  ai_severity_score, ai_safety_score, ai_urgency_score, ai_frequency_score,
  ai_spam_suspicion, ai_spam_score,
  ai_explanation, requires_safety_review,
  verification_status, verified_by, verified_at, resolution_note
) values (
  '0000a1f0-0000-4000-8000-000000000007',
  'Dustbin overflowing near canteen',
  '[SAMPLE DATA] the garbage bin outside the main canteen is overflowing and waste is scattered around. flies everywhere',
  'Main Canteen',
  'Cleanliness and Hygiene',
  'High',
  'Reported',
  '0000b0f0-0000-4000-8000-000000000003',
  null,
  now() - interval '14 hours',
  null,
  'Cleanliness and Hygiene',
  0.843,
  'High',
  37.96,
  'Housekeeping and Sanitation',
  'rules',
  '1.1.0',
  now() - interval '14 hours',
  74,
  62,
  7.8,
  0,
  'none',
  0,
  '{"category":{"reasons":[{"code":"LEXICON_MATCH","message":"Report mentions \"dustbin\", \"garbage\", which maps to Cleanliness and Hygiene.","impact":10.12,"evidence":["dustbin","garbage"]}],"alternatives":[{"category":"Plumbing","confidence":0.497}]},"priority":{"factors":[{"key":"safetyRisk","label":"Safety risk","value":0.62,"weight":0.32,"contribution":19.84,"reasons":[{"code":"SAFETY_COMBINATION","message":"Pests reported where food is served.","impact":19.8,"evidence":["flies","canteen"]}]},{"key":"peopleAffected","label":"People affected","value":0.92,"weight":0.18,"contribution":16.56,"reasons":[{"code":"HIGH_FOOTFALL_LOCATION","message":"Main canteen is a high-traffic location.","impact":16.6,"evidence":["main canteen"]}]},{"key":"timeElapsed","label":"Time since reported","value":0.194,"weight":0.08,"contribution":1.56,"reasons":[]},{"key":"activityDisruption","label":"Disruption to campus activities","value":0,"weight":0.24,"contribution":0,"reasons":[]},{"key":"recurrence","label":"Recurring problem","value":0,"weight":0.11,"contribution":0,"reasons":[]},{"key":"corroboration","label":"Confirmed by others","value":0,"weight":0.07,"contribution":0,"reasons":[]}],"reasons":[{"code":"HUMAN_REVIEW_REQUIRED","message":"Flagged for prompt human review. This recommendation must not be used to close or downgrade the report automatically.","impact":0},{"code":"SAFETY_FLOOR_APPLIED","message":"Raised to High because the report describes a safety hazard. Safety reports are never filed below High.","impact":0},{"code":"SAFETY_COMBINATION","message":"Pests reported where food is served.","impact":19.8,"evidence":["flies","canteen"]},{"code":"HIGH_FOOTFALL_LOCATION","message":"Main canteen is a high-traffic location.","impact":16.6,"evidence":["main canteen"]}],"safetyFloorApplied":{"from":"Medium","to":"High"}},"department":{"reasons":[{"code":"CATEGORY_DEFAULT","message":"Cleanliness and Hygiene issues are handled by Housekeeping and Sanitation by default.","impact":1}]},"scores":{"severity":{"score":74,"reasons":[{"code":"SAFETY_COMBINATION","message":"Pests reported where food is served.","impact":19.8,"evidence":["flies","canteen"]},{"code":"HIGH_FOOTFALL_LOCATION","message":"Main canteen is a high-traffic location.","impact":16.6,"evidence":["main canteen"]}]},"safetyRisk":{"score":62,"reasons":[{"code":"SAFETY_COMBINATION","message":"Pests reported where food is served.","impact":19.8,"evidence":["flies","canteen"]}]},"urgency":{"score":7.8,"reasons":[{"code":"NO_URGENCY_SIGNAL","message":"No scheduled activity or long-running fault was mentioned.","impact":0}]},"frequency":{"score":0,"reasons":[{"code":"FIRST_REPORT","message":"No earlier complaint about this problem at this location.","impact":0}]}},"frequency":{"similarCount":0,"last7Days":0,"last30Days":0,"unresolvedCount":0,"relatedIssueIds":[],"score":0,"reasons":[{"code":"FIRST_REPORT","message":"No earlier complaint about this problem at this location.","impact":0}]},"spam":{"suspicion":"none","score":0,"flags":[],"requiresAdminAttention":false,"autoReject":false,"note":"Advisory only. A flagged report is still submitted and shown to the admin; nothing is rejected automatically."},"summary":"Classified as Cleanliness and Hygiene and recommended High priority (score 38/100), routed to Housekeeping and Sanitation. Pests reported where food is served. This report mentions a possible safety hazard and is flagged for prompt human review. Checked against 3 open reports; no duplicate found."}'::jsonb,
  true,
  'Pending Review',
  null,
  null,
  null
)
on conflict (id) do nothing;

insert into public.issues (
  id, title, description, location, category, priority, status,
  reporter_id, department, reported_at, resolved_at,
  ai_suggested_category, ai_category_confidence,
  ai_suggested_priority, ai_priority_score,
  ai_suggested_department, ai_engine, ai_module_version, ai_analyzed_at,
  ai_severity_score, ai_safety_score, ai_urgency_score, ai_frequency_score,
  ai_spam_suspicion, ai_spam_score,
  ai_explanation, requires_safety_review,
  verification_status, verified_by, verified_at, resolution_note
) values (
  '0000a1f0-0000-4000-8000-000000000008',
  'Wifi not working in library second floor',
  '[SAMPLE DATA] the wifi is not connecting on the second floor of the library. many students are unable to access online journals for their submission',
  'Main Library, 2nd Floor',
  'Internet and Connectivity',
  'Medium',
  'Assigned',
  '0000b0f0-0000-4000-8000-000000000002',
  'IT and Networking',
  now() - interval '8 hours',
  null,
  'Internet and Connectivity',
  0.982,
  'Medium',
  35.99,
  'IT and Networking',
  'rules',
  '1.1.0',
  now() - interval '8 hours',
  38,
  0,
  49.4,
  0,
  'none',
  0,
  '{"category":{"reasons":[{"code":"LEXICON_MATCH","message":"Report mentions \"wifi\", \"wifi not working\", which maps to Internet and Connectivity.","impact":18.617,"evidence":["wifi","wifi not working"]}],"alternatives":[]},"priority":{"factors":[{"key":"activityDisruption","label":"Disruption to campus activities","value":0.75,"weight":0.24,"contribution":18,"reasons":[{"code":"ACTIVITY_DISRUPTION","message":"Affects assignment submission (\"submission\").","impact":18,"evidence":["submission"]},{"code":"ACTIVITY_DISRUPTION","message":"Students are blocked from doing something (\"unable to\").","impact":12,"evidence":["unable to"]}]},{"key":"peopleAffected","label":"People affected","value":0.95,"weight":0.18,"contribution":17.1,"reasons":[{"code":"WIDE_SCOPE","message":"Report says \"many students\", so many people are affected.","impact":13.5,"evidence":["many students"]},{"code":"HIGH_FOOTFALL_LOCATION","message":"Main library is a high-traffic location.","impact":17.1,"evidence":["main library"]}]},{"key":"timeElapsed","label":"Time since reported","value":0.111,"weight":0.08,"contribution":0.89,"reasons":[]},{"key":"safetyRisk","label":"Safety risk","value":0,"weight":0.32,"contribution":0,"reasons":[]},{"key":"recurrence","label":"Recurring problem","value":0,"weight":0.11,"contribution":0,"reasons":[]},{"key":"corroboration","label":"Confirmed by others","value":0,"weight":0.07,"contribution":0,"reasons":[]}],"reasons":[{"code":"ACTIVITY_DISRUPTION","message":"Affects assignment submission (\"submission\").","impact":18,"evidence":["submission"]},{"code":"HIGH_FOOTFALL_LOCATION","message":"Main library is a high-traffic location.","impact":17.1,"evidence":["main library"]},{"code":"WIDE_SCOPE","message":"Report says \"many students\", so many people are affected.","impact":13.5,"evidence":["many students"]},{"code":"ACTIVITY_DISRUPTION","message":"Students are blocked from doing something (\"unable to\").","impact":12,"evidence":["unable to"]}],"safetyFloorApplied":null},"department":{"reasons":[{"code":"CATEGORY_DEFAULT","message":"Internet and Connectivity issues are handled by IT and Networking by default.","impact":1}]},"scores":{"severity":{"score":38,"reasons":[{"code":"HIGH_FOOTFALL_LOCATION","message":"Main library is a high-traffic location.","impact":17.1,"evidence":["main library"]},{"code":"WIDE_SCOPE","message":"Report says \"many students\", so many people are affected.","impact":13.5,"evidence":["many students"]}]},"safetyRisk":{"score":0,"reasons":[{"code":"NO_HAZARD_DETECTED","message":"No hazard wording was found in the report.","impact":0}]},"urgency":{"score":49.4,"reasons":[{"code":"ACTIVITY_DISRUPTION","message":"Affects assignment submission (\"submission\").","impact":18,"evidence":["submission"]},{"code":"ACTIVITY_DISRUPTION","message":"Students are blocked from doing something (\"unable to\").","impact":12,"evidence":["unable to"]}]},"frequency":{"score":0,"reasons":[{"code":"FIRST_REPORT","message":"No earlier complaint about this problem at this location.","impact":0}]}},"frequency":{"similarCount":0,"last7Days":0,"last30Days":0,"unresolvedCount":0,"relatedIssueIds":[],"score":0,"reasons":[{"code":"FIRST_REPORT","message":"No earlier complaint about this problem at this location.","impact":0}]},"spam":{"suspicion":"none","score":0,"flags":[],"requiresAdminAttention":false,"autoReject":false,"note":"Advisory only. A flagged report is still submitted and shown to the admin; nothing is rejected automatically."},"summary":"Classified as Internet and Connectivity and recommended Medium priority (score 36/100), routed to IT and Networking. Affects assignment submission (\"submission\"). Checked against 4 open reports; no duplicate found."}'::jsonb,
  false,
  'Approved',
  '0000b0f0-0000-4000-8000-0000000000a1',
  now() - interval '7.5 hours',
  null
)
on conflict (id) do nothing;

insert into public.issues (
  id, title, description, location, category, priority, status,
  reporter_id, department, reported_at, resolved_at,
  ai_suggested_category, ai_category_confidence,
  ai_suggested_priority, ai_priority_score,
  ai_suggested_department, ai_engine, ai_module_version, ai_analyzed_at,
  ai_severity_score, ai_safety_score, ai_urgency_score, ai_frequency_score,
  ai_spam_suspicion, ai_spam_score,
  ai_explanation, requires_safety_review,
  verification_status, verified_by, verified_at, resolution_note
) values (
  '0000a1f0-0000-4000-8000-000000000009',
  'Water dispenser leaking near main library',
  '[SAMPLE DATA] the water cooler outside the main library entrance is leaking continuously. water is spreading on the floor and the floor has become slippery',
  'Main Library, Ground Floor Entrance',
  'Plumbing',
  'High',
  'Reported',
  '0000b0f0-0000-4000-8000-000000000001',
  null,
  now() - interval '3 hours',
  null,
  'Plumbing',
  0.968,
  'High',
  39.19,
  'Plumbing and Water Supply',
  'rules',
  '1.1.0',
  now() - interval '3 hours',
  78.8,
  68,
  1.7,
  0,
  'none',
  0,
  '{"category":{"reasons":[{"code":"LEXICON_MATCH","message":"Report mentions \"water dispenser\", \"leaking\", \"water cooler\", which maps to Plumbing.","impact":15.378,"evidence":["water dispenser","leaking","water cooler"]}],"alternatives":[]},"priority":{"factors":[{"key":"safetyRisk","label":"Safety risk","value":0.68,"weight":0.32,"contribution":21.76,"reasons":[{"code":"SAFETY_HAZARD_TERM","message":"Report mentions \"slippery\" - slip and fall risk.","impact":21.8,"evidence":["slippery"]},{"code":"SAFETY_COMBINATION","message":"Wet walking surface is a slip risk.","impact":20.8,"evidence":["slippery","floor"]}]},{"key":"peopleAffected","label":"People affected","value":0.95,"weight":0.18,"contribution":17.1,"reasons":[{"code":"HIGH_FOOTFALL_LOCATION","message":"Main library is a high-traffic location.","impact":17.1,"evidence":["main library"]}]},{"key":"timeElapsed","label":"Time since reported","value":0.042,"weight":0.08,"contribution":0.33,"reasons":[]},{"key":"activityDisruption","label":"Disruption to campus activities","value":0,"weight":0.24,"contribution":0,"reasons":[]},{"key":"recurrence","label":"Recurring problem","value":0,"weight":0.11,"contribution":0,"reasons":[]},{"key":"corroboration","label":"Confirmed by others","value":0,"weight":0.07,"contribution":0,"reasons":[]}],"reasons":[{"code":"HUMAN_REVIEW_REQUIRED","message":"Flagged for prompt human review. This recommendation must not be used to close or downgrade the report automatically.","impact":0},{"code":"SAFETY_HAZARD_TERM","message":"Report mentions \"slippery\" - slip and fall risk.","impact":21.8,"evidence":["slippery"]},{"code":"SAFETY_COMBINATION","message":"Wet walking surface is a slip risk.","impact":20.8,"evidence":["slippery","floor"]},{"code":"HIGH_FOOTFALL_LOCATION","message":"Main library is a high-traffic location.","impact":17.1,"evidence":["main library"]}],"safetyFloorApplied":null},"department":{"reasons":[{"code":"CATEGORY_DEFAULT","message":"Plumbing issues are handled by Plumbing and Water Supply by default.","impact":1}]},"scores":{"severity":{"score":78.8,"reasons":[{"code":"SAFETY_HAZARD_TERM","message":"Report mentions \"slippery\" - slip and fall risk.","impact":21.8,"evidence":["slippery"]},{"code":"SAFETY_COMBINATION","message":"Wet walking surface is a slip risk.","impact":20.8,"evidence":["slippery","floor"]},{"code":"HIGH_FOOTFALL_LOCATION","message":"Main library is a high-traffic location.","impact":17.1,"evidence":["main library"]}]},"safetyRisk":{"score":68,"reasons":[{"code":"SAFETY_HAZARD_TERM","message":"Report mentions \"slippery\" - slip and fall risk.","impact":21.8,"evidence":["slippery"]},{"code":"SAFETY_COMBINATION","message":"Wet walking surface is a slip risk.","impact":20.8,"evidence":["slippery","floor"]}]},"urgency":{"score":1.7,"reasons":[{"code":"NO_URGENCY_SIGNAL","message":"No scheduled activity or long-running fault was mentioned.","impact":0}]},"frequency":{"score":0,"reasons":[{"code":"FIRST_REPORT","message":"No earlier complaint about this problem at this location.","impact":0}]}},"frequency":{"similarCount":0,"last7Days":0,"last30Days":0,"unresolvedCount":0,"relatedIssueIds":[],"score":0,"reasons":[{"code":"FIRST_REPORT","message":"No earlier complaint about this problem at this location.","impact":0}]},"spam":{"suspicion":"none","score":0,"flags":[],"requiresAdminAttention":false,"autoReject":false,"note":"Advisory only. A flagged report is still submitted and shown to the admin; nothing is rejected automatically."},"summary":"Classified as Plumbing and recommended High priority (score 39.2/100), routed to Plumbing and Water Supply. Report mentions \"slippery\" - slip and fall risk. This report mentions a possible safety hazard and is flagged for prompt human review. Checked against 5 open reports; no duplicate found."}'::jsonb,
  true,
  'Pending Review',
  null,
  null,
  null
)
on conflict (id) do nothing;

insert into public.issues (
  id, title, description, location, category, priority, status,
  reporter_id, department, reported_at, resolved_at,
  ai_suggested_category, ai_category_confidence,
  ai_suggested_priority, ai_priority_score,
  ai_suggested_department, ai_engine, ai_module_version, ai_analyzed_at,
  ai_severity_score, ai_safety_score, ai_urgency_score, ai_frequency_score,
  ai_spam_suspicion, ai_spam_score,
  ai_explanation, requires_safety_review,
  verification_status, verified_by, verified_at, resolution_note
) values (
  '0000a1f0-0000-4000-8000-000000000010',
  'Leaking water cooler at library entrance',
  '[SAMPLE DATA] water is coming out of the drinking water unit near the library door, the floor is wet and someone could slip',
  'Main Library Entrance',
  'Plumbing',
  'High',
  'Reported',
  '0000b0f0-0000-4000-8000-000000000002',
  null,
  now() - interval '2.8 hours',
  null,
  'Plumbing',
  0.952,
  'High',
  43.63,
  'Plumbing and Water Supply',
  'rules',
  '1.1.0',
  now() - interval '2.8 hours',
  77,
  65,
  1.6,
  28.3,
  'none',
  0,
  '{"category":{"reasons":[{"code":"LEXICON_MATCH","message":"Report mentions \"water cooler\", \"leaking\", \"drinking water\", which maps to Plumbing.","impact":13.12,"evidence":["water cooler","leaking","drinking water"]}],"alternatives":[]},"priority":{"factors":[{"key":"safetyRisk","label":"Safety risk","value":0.65,"weight":0.32,"contribution":20.8,"reasons":[{"code":"SAFETY_COMBINATION","message":"Wet walking surface is a slip risk.","impact":20.8,"evidence":["wet","floor"]},{"code":"SAFETY_HAZARD_TERM","message":"Report mentions \"slip\" - slip risk.","impact":17.6,"evidence":["slip"]}]},{"key":"peopleAffected","label":"People affected","value":0.95,"weight":0.18,"contribution":17.1,"reasons":[{"code":"HIGH_FOOTFALL_LOCATION","message":"Main library is a high-traffic location.","impact":17.1,"evidence":["main library"]}]},{"key":"recurrence","label":"Recurring problem","value":0.333,"weight":0.11,"contribution":3.67,"reasons":[{"code":"HISTORY_AT_LOCATION","message":"1 earlier report of the same kind at this location.","impact":3.7}]},{"key":"corroboration","label":"Confirmed by others","value":0.25,"weight":0.07,"contribution":1.75,"reasons":[{"code":"CONFIRMED_BY_OTHERS","message":"1 other report confirm this problem.","impact":1.8}]},{"key":"timeElapsed","label":"Time since reported","value":0.039,"weight":0.08,"contribution":0.31,"reasons":[]},{"key":"activityDisruption","label":"Disruption to campus activities","value":0,"weight":0.24,"contribution":0,"reasons":[]}],"reasons":[{"code":"HUMAN_REVIEW_REQUIRED","message":"Flagged for prompt human review. This recommendation must not be used to close or downgrade the report automatically.","impact":0},{"code":"SAFETY_COMBINATION","message":"Wet walking surface is a slip risk.","impact":20.8,"evidence":["wet","floor"]},{"code":"SAFETY_HAZARD_TERM","message":"Report mentions \"slip\" - slip risk.","impact":17.6,"evidence":["slip"]},{"code":"HIGH_FOOTFALL_LOCATION","message":"Main library is a high-traffic location.","impact":17.1,"evidence":["main library"]},{"code":"HISTORY_AT_LOCATION","message":"1 earlier report of the same kind at this location.","impact":3.7},{"code":"CONFIRMED_BY_OTHERS","message":"1 other report confirm this problem.","impact":1.8}],"safetyFloorApplied":null},"department":{"reasons":[{"code":"CATEGORY_DEFAULT","message":"Plumbing issues are handled by Plumbing and Water Supply by default.","impact":1}]},"scores":{"severity":{"score":77,"reasons":[{"code":"SAFETY_COMBINATION","message":"Wet walking surface is a slip risk.","impact":20.8,"evidence":["wet","floor"]},{"code":"SAFETY_HAZARD_TERM","message":"Report mentions \"slip\" - slip risk.","impact":17.6,"evidence":["slip"]},{"code":"HIGH_FOOTFALL_LOCATION","message":"Main library is a high-traffic location.","impact":17.1,"evidence":["main library"]}]},"safetyRisk":{"score":65,"reasons":[{"code":"SAFETY_COMBINATION","message":"Wet walking surface is a slip risk.","impact":20.8,"evidence":["wet","floor"]},{"code":"SAFETY_HAZARD_TERM","message":"Report mentions \"slip\" - slip risk.","impact":17.6,"evidence":["slip"]}]},"urgency":{"score":1.6,"reasons":[{"code":"NO_URGENCY_SIGNAL","message":"No scheduled activity or long-running fault was mentioned.","impact":0}]},"frequency":{"score":28.3,"reasons":[{"code":"SIMILAR_COMPLAINTS","message":"1 earlier complaint about the same problem at this location in the last 60 days.","impact":28.3},{"code":"STILL_OPEN","message":"1 is still unresolved.","impact":3}]}},"frequency":{"similarCount":1,"last7Days":1,"last30Days":1,"unresolvedCount":1,"relatedIssueIds":["0000a1f0-0000-4000-8000-000000000009"],"score":28.3,"reasons":[{"code":"SIMILAR_COMPLAINTS","message":"1 earlier complaint about the same problem at this location in the last 60 days.","impact":28.3},{"code":"STILL_OPEN","message":"1 is still unresolved.","impact":3}]},"spam":{"suspicion":"none","score":0,"flags":[],"requiresAdminAttention":false,"autoReject":false,"note":"Advisory only. A flagged report is still submitted and shown to the admin; nothing is rejected automatically."},"summary":"Classified as Plumbing and recommended High priority (score 43.6/100), routed to Plumbing and Water Supply. Wet walking surface is a slip risk. This report mentions a possible safety hazard and is flagged for prompt human review. 1 existing report looks like the same problem and needs your confirmation before linking."}'::jsonb,
  true,
  'Pending Review',
  null,
  null,
  null
)
on conflict (id) do nothing;

insert into public.issues (
  id, title, description, location, category, priority, status,
  reporter_id, department, reported_at, resolved_at,
  ai_suggested_category, ai_category_confidence,
  ai_suggested_priority, ai_priority_score,
  ai_suggested_department, ai_engine, ai_module_version, ai_analyzed_at,
  ai_severity_score, ai_safety_score, ai_urgency_score, ai_frequency_score,
  ai_spam_suspicion, ai_spam_score,
  ai_explanation, requires_safety_review,
  verification_status, verified_by, verified_at, resolution_note
) values (
  '0000a1f0-0000-4000-8000-000000000011',
  'Exposed wire near AB1 corridor socket',
  '[SAMPLE DATA] there is an exposed wire hanging from the switch board in the corridor outside room 204. students touch it while passing',
  'AB1 Block, 2nd Floor, Corridor',
  'Electrical',
  'Critical',
  'Reported',
  '0000b0f0-0000-4000-8000-000000000004',
  null,
  now() - interval '1 hours',
  null,
  'Electrical',
  0.982,
  'Critical',
  43.11,
  'Electrical Maintenance',
  'rules',
  '1.1.0',
  now() - interval '1 hours',
  85,
  95,
  0.6,
  0,
  'none',
  0,
  '{"category":{"reasons":[{"code":"LEXICON_MATCH","message":"Report mentions \"exposed wire\", \"wire\", \"socket\", \"switch board\", which maps to Electrical.","impact":18.871,"evidence":["exposed wire","wire","socket","switch board"]}],"alternatives":[]},"priority":{"factors":[{"key":"safetyRisk","label":"Safety risk","value":0.95,"weight":0.32,"contribution":30.4,"reasons":[{"code":"SAFETY_HAZARD_TERM","message":"Report mentions \"exposed wire\" - exposed electrical wiring.","impact":30.4,"evidence":["exposed wire"]}]},{"key":"peopleAffected","label":"People affected","value":0.7,"weight":0.18,"contribution":12.6,"reasons":[{"code":"HIGH_FOOTFALL_LOCATION","message":"Corridor is a high-traffic location.","impact":12.6,"evidence":["corridor"]}]},{"key":"timeElapsed","label":"Time since reported","value":0.014,"weight":0.08,"contribution":0.11,"reasons":[]},{"key":"activityDisruption","label":"Disruption to campus activities","value":0,"weight":0.24,"contribution":0,"reasons":[]},{"key":"recurrence","label":"Recurring problem","value":0,"weight":0.11,"contribution":0,"reasons":[]},{"key":"corroboration","label":"Confirmed by others","value":0,"weight":0.07,"contribution":0,"reasons":[]}],"reasons":[{"code":"HUMAN_REVIEW_REQUIRED","message":"Flagged for prompt human review. This recommendation must not be used to close or downgrade the report automatically.","impact":0},{"code":"SEVERE_HAZARD","message":"Escalated to Critical: the report describes an immediate danger to people.","impact":0},{"code":"SAFETY_HAZARD_TERM","message":"Report mentions \"exposed wire\" - exposed electrical wiring.","impact":30.4,"evidence":["exposed wire"]},{"code":"HIGH_FOOTFALL_LOCATION","message":"Corridor is a high-traffic location.","impact":12.6,"evidence":["corridor"]}],"safetyFloorApplied":{"from":"High","to":"Critical"}},"department":{"reasons":[{"code":"CATEGORY_DEFAULT","message":"Electrical issues are handled by Electrical Maintenance by default.","impact":1}]},"scores":{"severity":{"score":85,"reasons":[{"code":"SAFETY_HAZARD_TERM","message":"Report mentions \"exposed wire\" - exposed electrical wiring.","impact":30.4,"evidence":["exposed wire"]},{"code":"HIGH_FOOTFALL_LOCATION","message":"Corridor is a high-traffic location.","impact":12.6,"evidence":["corridor"]}]},"safetyRisk":{"score":95,"reasons":[{"code":"SAFETY_HAZARD_TERM","message":"Report mentions \"exposed wire\" - exposed electrical wiring.","impact":30.4,"evidence":["exposed wire"]}]},"urgency":{"score":0.6,"reasons":[{"code":"NO_URGENCY_SIGNAL","message":"No scheduled activity or long-running fault was mentioned.","impact":0}]},"frequency":{"score":0,"reasons":[{"code":"FIRST_REPORT","message":"No earlier complaint about this problem at this location.","impact":0}]}},"frequency":{"similarCount":0,"last7Days":0,"last30Days":0,"unresolvedCount":0,"relatedIssueIds":[],"score":0,"reasons":[{"code":"FIRST_REPORT","message":"No earlier complaint about this problem at this location.","impact":0}]},"spam":{"suspicion":"none","score":0,"flags":[],"requiresAdminAttention":false,"autoReject":false,"note":"Advisory only. A flagged report is still submitted and shown to the admin; nothing is rejected automatically."},"summary":"Classified as Electrical and recommended Critical priority (score 43.1/100), routed to Electrical Maintenance. Report mentions \"exposed wire\" - exposed electrical wiring. This report mentions a possible safety hazard and is flagged for prompt human review. Checked against 7 open reports; no duplicate found."}'::jsonb,
  true,
  'Pending Review',
  null,
  null,
  null
)
on conflict (id) do nothing;


-- Duplicate suggestions, all pending human review ---------------------------

insert into public.issue_relationships (
  id, issue_id, related_issue_id, similarity_score, verdict, signals,
  review_status, do_not_auto_merge, detected_by
) values (
  '0000c2f0-0000-4000-8000-000000000001',
  '0000a1f0-0000-4000-8000-000000000010',
  '0000a1f0-0000-4000-8000-000000000009',
  0.733,
  'likely_duplicate',
  '{"signals":{"descriptionSimilarity":0.551,"titleSimilarity":0.662,"assetOverlap":1,"locationMatch":0.85,"categoryMatch":0.5,"timeProximity":0.998},"reasons":[{"code":"SAME_ASSET","message":"Both reports describe the same item: water dispenser.","impact":18,"evidence":["water dispenser"]},{"code":"LOCATION_MATCH","message":"Both reports are at library.","impact":17},{"code":"SHARED_TERMS","message":"Both descriptions mention \"water\", \"dispenser\", \"library\", \"leak\".","impact":16.5,"evidence":["water","dispenser","library","leak","floor","entrance"]},{"code":"SIMILAR_TITLE","message":"Titles are closely worded (\"Water dispenser leaking near main library\").","impact":13.2},{"code":"REPORTED_CLOSE_IN_TIME","message":"Both reports were filed within a short span of each other.","impact":5}],"sharedTerms":["water","dispenser","library","leak","floor","entrance"]}'::jsonb,
  'pending',
  true,
  'rules'
)
on conflict (issue_id, related_issue_id) do nothing;


-- Status history, so the resolution timeline is not empty -------------------

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000001',
  null,
  'Reported',
  '0000b0f0-0000-4000-8000-000000000004',
  'Report submitted.',
  now() - interval '240 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000001',
  'Reported',
  'In Progress',
  null,
  'Assigned to Lab and Equipment Support.',
  now() - interval '239 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000001',
  'In Progress',
  'Resolved',
  null,
  '[SAMPLE DATA] Simulated repair completed and verified.',
  now() - interval '216 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000002',
  null,
  'Reported',
  '0000b0f0-0000-4000-8000-000000000003',
  'Report submitted.',
  now() - interval '120 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000002',
  'Reported',
  'Assigned',
  null,
  'Assigned to Housekeeping and Sanitation.',
  now() - interval '119 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000003',
  null,
  'Reported',
  '0000b0f0-0000-4000-8000-000000000001',
  'Report submitted.',
  now() - interval '96 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000003',
  'Reported',
  'In Progress',
  null,
  'Assigned to Lab and Equipment Support.',
  now() - interval '95 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000003',
  'In Progress',
  'Resolved',
  null,
  '[SAMPLE DATA] Simulated repair completed and verified.',
  now() - interval '72 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000004',
  null,
  'Reported',
  '0000b0f0-0000-4000-8000-000000000003',
  'Report submitted.',
  now() - interval '48 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000004',
  'Reported',
  'In Progress',
  null,
  'Assigned to Civil and Infrastructure.',
  now() - interval '47 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000004',
  'In Progress',
  'Resolved',
  null,
  '[SAMPLE DATA] Simulated repair completed and verified.',
  now() - interval '12 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000005',
  null,
  'Reported',
  '0000b0f0-0000-4000-8000-000000000001',
  'Report submitted.',
  now() - interval '30 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000005',
  'Reported',
  'In Progress',
  null,
  'Assigned to Civil and Infrastructure.',
  now() - interval '29 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000006',
  null,
  'Reported',
  '0000b0f0-0000-4000-8000-000000000002',
  'Report submitted.',
  now() - interval '20 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000006',
  'Reported',
  'In Progress',
  null,
  'Assigned to Lab and Equipment Support.',
  now() - interval '19 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000007',
  null,
  'Reported',
  '0000b0f0-0000-4000-8000-000000000003',
  'Report submitted.',
  now() - interval '14 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000008',
  null,
  'Reported',
  '0000b0f0-0000-4000-8000-000000000002',
  'Report submitted.',
  now() - interval '8 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000008',
  'Reported',
  'Assigned',
  null,
  'Assigned to IT and Networking.',
  now() - interval '7 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000009',
  null,
  'Reported',
  '0000b0f0-0000-4000-8000-000000000001',
  'Report submitted.',
  now() - interval '3 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000010',
  null,
  'Reported',
  '0000b0f0-0000-4000-8000-000000000002',
  'Report submitted.',
  now() - interval '2.8 hours'
)
on conflict do nothing;

insert into public.issue_updates (issue_id, previous_status, new_status, actor_id, comment, created_at)
values (
  '0000a1f0-0000-4000-8000-000000000011',
  null,
  'Reported',
  '0000b0f0-0000-4000-8000-000000000004',
  'Report submitted.',
  now() - interval '1 hours'
)
on conflict do nothing;


commit;

-- Sanity checks after running this file:
--   select status, count(*) from public.issues group by status;
--   select * from public.duplicate_review_queue;
--   select title from public.issues where requires_safety_review;

