// Ordered schema migrations. The database records the last applied migration in
// PRAGMA user_version. Append new migrations to the end and never edit or reorder
// one that has shipped. Migrations 1-3 reproduce the schema that earlier releases
// created at startup, so they are written to be safe on databases created before
// this file existed (user_version 0, tables and some columns already present).

import { createAreaSchema, backfillAreas } from './areas.mjs';

function addColumnIfMissing(db, table, column, type) {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some(item => item.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
}

export const migrations = [
  {
    name: 'core pilot tables',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
          password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('family','professional','admin'))
        );
        CREATE TABLE IF NOT EXISTS family_profiles (
          user_id INTEGER PRIMARY KEY REFERENCES users(id),
          birthday TEXT NOT NULL DEFAULT '',
          language TEXT NOT NULL DEFAULT '',
          favorite_service TEXT NOT NULL DEFAULT '',
          photo TEXT NOT NULL DEFAULT ''
        );
        CREATE TABLE IF NOT EXISTS sessions (
          token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS professionals (
          user_id INTEGER PRIMARY KEY REFERENCES users(id), category TEXT NOT NULL, locality TEXT NOT NULL,
          experience INTEGER NOT NULL, skills TEXT NOT NULL, availability TEXT NOT NULL, charges INTEGER NOT NULL,
          consent_at TEXT NOT NULL, visible INTEGER NOT NULL, approved INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS requirements (
          id INTEGER PRIMARY KEY, family_id INTEGER NOT NULL REFERENCES users(id), category TEXT NOT NULL,
          locality TEXT NOT NULL, schedule TEXT NOT NULL, budget INTEGER NOT NULL, details TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'submitted', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS enquiries (
          id INTEGER PRIMARY KEY, requirement_id INTEGER NOT NULL REFERENCES requirements(id),
          professional_id INTEGER NOT NULL REFERENCES professionals(user_id), status TEXT NOT NULL DEFAULT 'requested'
        );
        DROP INDEX IF EXISTS active_enquiry;
        CREATE UNIQUE INDEX active_enquiry ON enquiries(requirement_id)
          WHERE status IN ('requested','accepted','family_accepted','connected');
        CREATE TABLE IF NOT EXISTS audit (
          id INTEGER PRIMARY KEY, actor INTEGER NOT NULL REFERENCES users(id), action TEXT NOT NULL,
          subject INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);
    }
  },
  {
    // Existing profiles remain private until their owner explicitly opts in.
    name: 'professional directory consent',
    up(db) { addColumnIfMissing(db, 'professionals', 'directory_consent_at', 'TEXT'); }
  },
  {
    // Leave legacy amounts unqualified until the owner supplies a period.
    name: 'rate periods and visit duration',
    up(db) {
      addColumnIfMissing(db, 'requirements', 'budget_unit', 'TEXT');
      addColumnIfMissing(db, 'requirements', 'duration_minutes', 'INTEGER');
      addColumnIfMissing(db, 'professionals', 'charges_unit', 'TEXT');
    }
  },
  {
    // One active code per account and purpose (src/routes/recovery.mjs). Existing
    // accounts stay unverified until their owner proves the address.
    name: 'verification codes and email verification',
    up(db) {
      db.exec(`CREATE TABLE IF NOT EXISTS verification_codes (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        purpose TEXT NOT NULL CHECK(purpose IN ('password_reset','email_verification')),
        code_hash TEXT NOT NULL, expires INTEGER NOT NULL, sent_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, purpose)
      )`);
      addColumnIfMissing(db, 'users', 'email_verified_at', 'TEXT');
    }
  },
  {
    // Structured cities, served localities and weekly availability (bitmasks over
    // public/areas.js weekdays and dayParts). Recognisable legacy area text is split
    // into a city and localities; the rest keeps matching on its text.
    name: 'cities, localities and availability',
    up(db) {
      for (const table of ['requirements', 'professionals']) {
        addColumnIfMissing(db, table, 'city', 'TEXT');
        addColumnIfMissing(db, table, 'avail_days', 'INTEGER');
        addColumnIfMissing(db, table, 'avail_periods', 'INTEGER');
      }
      createAreaSchema(db);
      backfillAreas(db);
    }
  },
  {
    // Lets people see and sign out individual devices. Sessions created before
    // this migration have no details and are shown as "Earlier sign-in".
    name: 'session device details',
    up(db) {
      addColumnIfMissing(db, 'sessions', 'created_at', 'INTEGER');
      addColumnIfMissing(db, 'sessions', 'last_seen_at', 'INTEGER');
      addColumnIfMissing(db, 'sessions', 'client', 'TEXT');
      addColumnIfMissing(db, 'sessions', 'device', 'TEXT');
    }
  },
  {
    // In-app notifications (src/notifications.mjs). Removed with their account.
    name: 'notifications',
    up(db) {
      db.exec(`CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind TEXT NOT NULL, subject INTEGER NOT NULL, created_at INTEGER NOT NULL, read_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS notifications_user ON notifications(user_id, id);`);
    }
  },
  {
    // The Founding 100 campaign used to create and alter its own tables at
    // startup (founding.mjs, founding-benefits.mjs). This reproduces that schema
    // and is safe on databases where those tables and columns already exist.
    name: 'founding 100 campaign tables',
    up(db) {
      db.exec(`CREATE TABLE IF NOT EXISTS founding_invitations (
        id INTEGER PRIMARY KEY CHECK(id BETWEEN 1 AND 100), token TEXT NOT NULL UNIQUE,
        household_reference TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, first_scan_at TEXT, last_scan_at TEXT,
        scan_count INTEGER NOT NULL DEFAULT 0, activation_status TEXT NOT NULL DEFAULT 'not_started',
        member_id TEXT, coupon TEXT, hamper_status TEXT NOT NULL DEFAULT 'not_scheduled'
      )`);
      for (const [column, type] of [['family_id','INTEGER'], ['mobile','TEXT'], ['locality','TEXT'], ['invite_coupon','TEXT'],
        ['coupon_used_at','TEXT'], ['coupon_reset_at','TEXT'], ['enrolled_at','TEXT']]) {
        addColumnIfMissing(db, 'founding_invitations', column, type);
      }
      db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS founding_family ON founding_invitations(family_id) WHERE family_id IS NOT NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS founding_invite_coupon ON founding_invitations(invite_coupon) WHERE invite_coupon IS NOT NULL;
        CREATE TABLE IF NOT EXISTS founding_benefits (
          id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
          status TEXT NOT NULL CHECK(status IN ('confirmed','proposed','hidden')),
          revision INTEGER NOT NULL DEFAULT 1
        );`);
    }
  },
  {
    // Deleted accounts are anonymised, not removed, so the other party's
    // request and introduction history stays intact (src/routes/account.mjs).
    name: 'account deletion',
    up(db) { addColumnIfMissing(db, 'users', 'deleted_at', 'TEXT'); }
  },
  {
    // Email copies of notifications (src/notifications.mjs), sent with retries
    // by a background worker. Accounts can turn the emails off.
    name: 'notification emails',
    up(db) {
      addColumnIfMissing(db, 'users', 'email_notifications', 'INTEGER NOT NULL DEFAULT 1');
      db.exec(`CREATE TABLE IF NOT EXISTS email_outbox (
        id INTEGER PRIMARY KEY,
        notification_id INTEGER NOT NULL UNIQUE REFERENCES notifications(id) ON DELETE CASCADE,
        attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at INTEGER NOT NULL,
        sent_at INTEGER, failed_at INTEGER, last_error TEXT
      );
      CREATE INDEX IF NOT EXISTS email_outbox_due ON email_outbox(next_attempt_at) WHERE sent_at IS NULL AND failed_at IS NULL;`);
    }
  },
  {
    name: 'independent session management identifiers',
    up(db) {
      db.exec(`ALTER TABLE sessions ADD COLUMN public_id TEXT;
        UPDATE sessions SET public_id=lower(hex(randomblob(8)));
        CREATE UNIQUE INDEX session_public_id ON sessions(public_id);
        CREATE INDEX account_sessions ON sessions(user_id,expires);`);
    }
  },
  {
    name: 'visit offers and appointments',
    up(db) {
      db.exec(`CREATE TABLE visits (
        id INTEGER PRIMARY KEY, enquiry_id INTEGER NOT NULL REFERENCES enquiries(id),
        starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL CHECK(ends_at > starts_at),
        status TEXT NOT NULL CHECK(status IN ('offered','confirmed','cancelled','moved','completed'))
      );
      CREATE INDEX visits_by_intro ON visits(enquiry_id,status,ends_at);
      CREATE INDEX visits_by_time ON visits(status,ends_at);`);
    }
  },
  {
    name: 'weekly visit series',
    up(db) {
      db.exec(`ALTER TABLE visits ADD COLUMN series_id INTEGER REFERENCES visits(id);
        CREATE INDEX visits_series ON visits(series_id, status, starts_at);`);
    }
  },
  {
    name: 'professional time off',
    up(db) {
      db.exec(`CREATE TABLE professional_time_off (
        id INTEGER PRIMARY KEY, professional_id INTEGER NOT NULL REFERENCES users(id),
        starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL CHECK(ends_at>starts_at),
        withdrawn_at INTEGER
      );
      CREATE INDEX time_off_active ON professional_time_off(professional_id,ends_at,starts_at) WHERE withdrawn_at IS NULL;`);
    }
  }
, {name:'visit reschedule requests',up(db) {
    db.exec('ALTER TABLE visits ADD COLUMN reschedule_requested INTEGER NOT NULL DEFAULT 0 CHECK(reschedule_requested IN (0,1))');
  }}
, {name:'visit replacements',up(db){db.exec(`CREATE TABLE visit_replacements (
 id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES visits(id), professional_id INTEGER REFERENCES users(id),
 status TEXT NOT NULL CHECK(status IN ('requested','proposed','accepted','completed','withdrawn')),
 new_visit_id INTEGER REFERENCES visits(id));
 CREATE UNIQUE INDEX pending_visit_replacement ON visit_replacements(visit_id) WHERE status IN ('requested','proposed','accepted');`);}}
, {name:'visit reminders and attendance',up(db){db.exec(`
 ALTER TABLE visits ADD COLUMN reminded_at INTEGER;
 ALTER TABLE visits ADD COLUMN checked_in_at INTEGER;
 ALTER TABLE visits ADD COLUMN completed_at INTEGER;
 ALTER TABLE visits ADD COLUMN family_confirmed_at INTEGER;
 CREATE INDEX visits_reminders ON visits(starts_at) WHERE status='confirmed' AND reminded_at IS NULL;
`);}}
, {name:'private support requests',up(db){db.exec(`CREATE TABLE support_requests(
 id INTEGER PRIMARY KEY,reporter_id INTEGER NOT NULL REFERENCES users(id),visit_id INTEGER REFERENCES visits(id),
 kind TEXT NOT NULL CHECK(kind IN ('general','visit','attendance')),status TEXT NOT NULL CHECK(status IN ('open','resolved')),version INTEGER NOT NULL);
 CREATE INDEX support_queue ON support_requests(status,id);
 CREATE INDEX support_owner ON support_requests(reporter_id,id);
 CREATE TABLE support_messages(id INTEGER PRIMARY KEY,request_id INTEGER NOT NULL REFERENCES support_requests(id),author_id INTEGER NOT NULL REFERENCES users(id),message TEXT NOT NULL,created_at INTEGER NOT NULL);
 CREATE INDEX support_thread ON support_messages(request_id,id);`);}}
, {
    // Every dashboard load filters by these columns; without indexes each one scans the whole table.
    name:'account lookup indexes',
    up(db) {
      db.exec(`CREATE INDEX requirements_family ON requirements(family_id, id);
        CREATE INDEX enquiries_professional ON enquiries(professional_id, id);
        CREATE INDEX enquiries_requirement ON enquiries(requirement_id, id);
        CREATE INDEX sessions_expiry ON sessions(expires);`);
    }
  }, {
    name:'professional identity and background checks',
    up(db) {
      db.exec(`CREATE TABLE professional_checks(
        professional_id INTEGER NOT NULL REFERENCES users(id), kind TEXT NOT NULL,
        outcome TEXT NOT NULL CHECK(outcome IN ('passed','problem')), method TEXT NOT NULL,
        checked_at INTEGER NOT NULL, expires_at INTEGER, checked_by INTEGER NOT NULL REFERENCES users(id),
        PRIMARY KEY(professional_id, kind));`);
    }
  }, {
    // A family can ask for someone they found in the staff directory. The team still makes the introduction.
    name:'requested professional',
    up(db) { addColumnIfMissing(db, 'requirements', 'requested_professional_id', 'INTEGER REFERENCES users(id)'); }
  }, {
    // Administrators can invite colleagues and ask for an emailed code at sign-in (src/business/team.mjs).
    name:'team invitations and sign-in codes',
    up(db) {
      addColumnIfMissing(db, 'users', 'sign_in_code', 'INTEGER NOT NULL DEFAULT 0');
      db.exec(`CREATE TABLE team_invitations(
        id INTEGER PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, email TEXT NOT NULL, expires INTEGER NOT NULL,
        created_by INTEGER NOT NULL REFERENCES users(id), used_by INTEGER REFERENCES users(id), revoked_at INTEGER);
      CREATE TABLE sign_in_challenges(
        token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        code_hash TEXT, attempts INTEGER NOT NULL DEFAULT 0, expires INTEGER NOT NULL);
      CREATE TABLE recovery_codes(
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, code_hash TEXT NOT NULL, PRIMARY KEY(user_id, code_hash));`);
    }
  }, {
    // The founder's choices: business details, policies, where the business is open and what it costs.
    // Everything starts empty, which keeps the public site as it was.
    name:'business settings, policies, open areas and plans',
    up(db) {
      db.exec(`CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL, updated_by INTEGER NOT NULL REFERENCES users(id));
      CREATE TABLE policies(
        id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('privacy','terms','cancellation','complaints')), body TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('draft','published')), revision INTEGER NOT NULL,
        created_by INTEGER NOT NULL REFERENCES users(id), updated_at INTEGER NOT NULL, published_by INTEGER REFERENCES users(id), published_at INTEGER);
      CREATE UNIQUE INDEX policy_draft ON policies(kind) WHERE status='draft';
      CREATE TABLE policy_acceptances(
        user_id INTEGER NOT NULL REFERENCES users(id), policy_id INTEGER NOT NULL REFERENCES policies(id),
        accepted_at INTEGER NOT NULL, PRIMARY KEY(user_id, policy_id));
      CREATE TABLE open_areas(
        id INTEGER PRIMARY KEY, category TEXT NOT NULL DEFAULT '', city TEXT NOT NULL, locality TEXT NOT NULL DEFAULT '',
        locality_key TEXT NOT NULL DEFAULT '', UNIQUE(category, city, locality_key));
      CREATE TABLE waiting_list(
        id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, category TEXT NOT NULL,
        city TEXT NOT NULL, locality TEXT NOT NULL, locality_key TEXT NOT NULL, created_at INTEGER NOT NULL, told_at INTEGER,
        UNIQUE(user_id, category, city, locality_key));
      CREATE TABLE plans(
        id INTEGER PRIMARY KEY, category TEXT NOT NULL, name TEXT NOT NULL, summary TEXT NOT NULL, includes TEXT NOT NULL,
        visits INTEGER, visit_minutes INTEGER, price_paise INTEGER NOT NULL CHECK(price_paise>0),
        period TEXT NOT NULL CHECK(period IN ('visit','week','month')), notice_days INTEGER,
        status TEXT NOT NULL CHECK(status IN ('draft','published','retired')), revision INTEGER NOT NULL, updated_at INTEGER NOT NULL);`);
      addColumnIfMissing(db, 'requirements', 'plan_id', 'INTEGER REFERENCES plans(id)');
    }
  }, {
    // What each family agreed to pay, and what they have paid. Amounts are whole paise. Payments are never
    // edited or deleted: a mistake is marked void and keeps its receipt number.
    name:'agreements, payments and receipts',
    up(db) {
      db.exec(`CREATE TABLE agreements(
        id INTEGER PRIMARY KEY, enquiry_id INTEGER NOT NULL REFERENCES enquiries(id), family_id INTEGER NOT NULL REFERENCES users(id),
        professional_id INTEGER NOT NULL REFERENCES users(id), plan_id INTEGER REFERENCES plans(id), category TEXT NOT NULL,
        title TEXT NOT NULL, includes TEXT NOT NULL, visits INTEGER, visit_minutes INTEGER, price_paise INTEGER NOT NULL CHECK(price_paise>0),
        period TEXT NOT NULL CHECK(period IN ('visit','week','month')), notice_days INTEGER, starts_on TEXT NOT NULL, ends_on TEXT,
        status TEXT NOT NULL CHECK(status IN ('offered','active','declined','withdrawn','ended')), revision INTEGER NOT NULL,
        pay_paise INTEGER, pay_unit TEXT CHECK(pay_unit IN ('visit','hour','month')), end_reason TEXT,
        created_by INTEGER NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL, answered_at INTEGER);
      CREATE UNIQUE INDEX agreement_open ON agreements(enquiry_id) WHERE status IN ('offered','active');
      CREATE INDEX agreements_family ON agreements(family_id, id);
      CREATE INDEX agreements_professional ON agreements(professional_id, id);
      CREATE TABLE payments(
        id INTEGER PRIMARY KEY, agreement_id INTEGER NOT NULL REFERENCES agreements(id),
        kind TEXT NOT NULL CHECK(kind IN ('payment','refund')), status TEXT NOT NULL CHECK(status IN ('reported','recorded','void')),
        method TEXT NOT NULL CHECK(method IN ('upi','bank','cash','online')), amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
        reference TEXT NOT NULL, paid_on TEXT NOT NULL, receipt_number TEXT UNIQUE, issued_by TEXT, issued_to TEXT,
        created_by INTEGER NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL,
        recorded_by INTEGER REFERENCES users(id), recorded_at INTEGER, void_reason TEXT, voided_by INTEGER REFERENCES users(id), voided_at INTEGER);
      CREATE INDEX payments_agreement ON payments(agreement_id, id);
      CREATE INDEX payments_date ON payments(paid_on) WHERE status='recorded';
      CREATE TABLE receipt_series(series TEXT PRIMARY KEY, last INTEGER NOT NULL);
      CREATE TABLE payment_orders(
        id INTEGER PRIMARY KEY, provider TEXT NOT NULL, provider_order TEXT NOT NULL, agreement_id INTEGER NOT NULL REFERENCES agreements(id),
        amount_paise INTEGER NOT NULL, created_at INTEGER NOT NULL, paid_at INTEGER, UNIQUE(provider, provider_order));
      CREATE TABLE payment_events(provider TEXT NOT NULL, event_id TEXT NOT NULL, received_at INTEGER NOT NULL, PRIMARY KEY(provider, event_id));`);
    }
  }, {
    // Nobody shares open times until they say so. requested_start is the first visit a family asked for.
    name:'open times and requested visits',
    up(db) {
      addColumnIfMissing(db, 'professionals', 'openings_consent_at', 'TEXT');
      addColumnIfMissing(db, 'requirements', 'requested_start', 'INTEGER');
      // 1 when the family's request went straight to the professional, without the team introducing them.
      addColumnIfMissing(db, 'enquiries', 'direct', 'INTEGER NOT NULL DEFAULT 0');
    }
  }, {
    name:'safety concerns and attendance corrections',
    up(db) {
      db.exec(`CREATE TABLE incidents(
        id INTEGER PRIMARY KEY, reporter_id INTEGER NOT NULL REFERENCES users(id), visit_id INTEGER REFERENCES visits(id), kind TEXT NOT NULL,
        urgency TEXT NOT NULL CHECK(urgency IN ('urgent','standard')), status TEXT NOT NULL CHECK(status IN ('open','looking','closed')),
        owner_id INTEGER REFERENCES users(id), outcome TEXT, version INTEGER NOT NULL, created_at INTEGER NOT NULL, closed_at INTEGER);
      CREATE INDEX incidents_status ON incidents(status, id);
      CREATE INDEX incidents_reporter ON incidents(reporter_id, id);
      CREATE TABLE incident_notes(
        id INTEGER PRIMARY KEY, incident_id INTEGER NOT NULL REFERENCES incidents(id), author_id INTEGER NOT NULL REFERENCES users(id),
        note TEXT NOT NULL, shared INTEGER NOT NULL, created_at INTEGER NOT NULL);
      CREATE INDEX incident_notes_incident ON incident_notes(incident_id, id);
      CREATE TABLE attendance_corrections(
        id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES visits(id), before TEXT NOT NULL, after TEXT NOT NULL,
        reason TEXT NOT NULL, corrected_by INTEGER NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL);
      CREATE INDEX corrections_visit ON attendance_corrections(visit_id, id);`);
    }
  }, {
    // Devices that asked for notifications (src/push.mjs), and reminders already sent (src/nudges.mjs).
    // Ending a session early, by signing out or changing a password, also stops its device's notifications.
    // One that simply runs out does not, or people would miss messages after a week away.
    name:'phone notifications and reminders',
    up(db) {
      db.exec(`CREATE TABLE app_keys(name TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE push_devices(
        id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, session TEXT NOT NULL, endpoint TEXT NOT NULL UNIQUE,
        p256dh TEXT NOT NULL, auth TEXT NOT NULL, device TEXT NOT NULL, created_at INTEGER NOT NULL, confirmed_at INTEGER NOT NULL);
      CREATE INDEX push_devices_user ON push_devices(user_id);
      CREATE TABLE push_outbox(
        id INTEGER PRIMARY KEY, notification_id INTEGER NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
        device_id INTEGER NOT NULL REFERENCES push_devices(id) ON DELETE CASCADE, attempts INTEGER NOT NULL DEFAULT 0,
        next_attempt_at INTEGER NOT NULL, sent_at INTEGER, failed_at INTEGER, UNIQUE(notification_id, device_id));
      CREATE INDEX push_outbox_due ON push_outbox(next_attempt_at) WHERE sent_at IS NULL AND failed_at IS NULL;
      CREATE INDEX push_outbox_device ON push_outbox(device_id);
      CREATE TRIGGER push_stops_with_session AFTER DELETE ON sessions WHEN OLD.expires>unixepoch()*1000
        BEGIN DELETE FROM push_devices WHERE session=OLD.token; END;
      CREATE TABLE nudges(kind TEXT NOT NULL, subject INTEGER NOT NULL, round INTEGER NOT NULL, sent_at INTEGER NOT NULL, PRIMARY KEY(kind, subject, round));
      CREATE INDEX audit_lookup ON audit(action, subject);`);
    }
  },
  {
    // The language someone chose for screens, emails and notifications. NULL until they choose.
    name: 'account language',
    up(db) { db.exec("ALTER TABLE users ADD COLUMN language TEXT CHECK (language IN ('en','hi'))"); }
  },
  {
    // Mobile numbers, the address for booked visits (src/places.mjs), and links for people without an email
    // (src/business/people.mjs). link_only accounts hold a made-up address in email, which is never shown or used.
    name: 'phones, visit addresses and links for people without email',
    up(db) {
      db.exec(`ALTER TABLE users ADD COLUMN phone TEXT;
      ALTER TABLE users ADD COLUMN link_only INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE professionals ADD COLUMN phone_consent_at TEXT;
      CREATE TABLE visit_places(requirement_id INTEGER PRIMARY KEY REFERENCES requirements(id), address TEXT NOT NULL, directions TEXT NOT NULL DEFAULT '',
        share_phone INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL);
      CREATE TABLE people_links(id INTEGER PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, role TEXT NOT NULL CHECK (role IN ('family','professional')),
        name TEXT NOT NULL, phone TEXT NOT NULL, language TEXT NOT NULL CHECK (language IN ('en','hi')), user_id INTEGER REFERENCES users(id), expires INTEGER NOT NULL,
        created_by INTEGER NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL, used_at INTEGER, used_by INTEGER REFERENCES users(id), revoked_at INTEGER);
      CREATE INDEX people_links_open ON people_links(expires) WHERE used_at IS NULL AND revoked_at IS NULL;`);
    }
  },
  {
    // The same days and time every week (src/routines.mjs). days is a mask, Monday first. filled_until is the last
    // date that visits were booked up to, so a visit someone cancelled is never booked again.
    name: 'regular visits',
    up(db) {
      db.exec(`CREATE TABLE routines(id INTEGER PRIMARY KEY, enquiry_id INTEGER NOT NULL REFERENCES enquiries(id), days INTEGER NOT NULL CHECK(days BETWEEN 1 AND 127),
        start_minute INTEGER NOT NULL CHECK(start_minute BETWEEN 0 AND 1439), duration_minutes INTEGER NOT NULL CHECK(duration_minutes BETWEEN 1 AND 1440),
        starts_on TEXT NOT NULL, ends_on TEXT, status TEXT NOT NULL CHECK(status IN ('offered','active','ended','declined','withdrawn')),
        replaces INTEGER REFERENCES routines(id), filled_until TEXT, created_by INTEGER NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL, accepted_at INTEGER);
      CREATE INDEX routines_by_pair ON routines(enquiry_id, status);
      ALTER TABLE visits ADD COLUMN routine_id INTEGER REFERENCES routines(id);
      CREATE INDEX visits_by_routine ON visits(routine_id, starts_at) WHERE routine_id IS NOT NULL;`);
    }
  },
  {
    // What the team has paid professionals, by month of work (src/business/books.mjs). Entries are cancelled, never edited.
    name: 'payments to professionals',
    up(db) {
      db.exec(`CREATE TABLE payouts(id INTEGER PRIMARY KEY, professional_id INTEGER NOT NULL REFERENCES users(id), month TEXT NOT NULL, amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
        method TEXT NOT NULL CHECK(method IN ('upi','bank','cash')), reference TEXT NOT NULL DEFAULT '', paid_on TEXT NOT NULL, paid_to TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'recorded' CHECK(status IN ('recorded','void')), created_by INTEGER NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL,
        void_reason TEXT, voided_by INTEGER REFERENCES users(id), voided_at INTEGER);
      CREATE INDEX payouts_by_month ON payouts(professional_id, month);`);
    }
  },
  {
    // What families tell the team about how it is going (src/business/feedback.mjs).
    name: 'family feedback',
    up(db) {
      db.exec(`CREATE TABLE feedback(id INTEGER PRIMARY KEY, enquiry_id INTEGER NOT NULL REFERENCES enquiries(id), score TEXT NOT NULL CHECK(score IN ('good','mixed','bad')),
        comment TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, handled_at INTEGER, handled_by INTEGER REFERENCES users(id), outcome TEXT);
      CREATE INDEX feedback_by_pair ON feedback(enquiry_id, created_at);
      CREATE INDEX feedback_open ON feedback(id) WHERE score<>'good' AND handled_at IS NULL;`);
    }
  },
  {
    // Families were not told that a professional would read their duties before this, so older requests stay with the team.
    name: 'duties shown to professionals',
    up(db) { db.exec('ALTER TABLE requirements ADD COLUMN details_shared INTEGER NOT NULL DEFAULT 0'); }
  },
  {
    // Google, Apple and mobile numbers (src/routes/sign-in.mjs). A number only signs someone in after a code sent to it
    // was entered, belongs to one account at a time, and has to be proved again if it changes.
    name: 'more ways to sign in',
    up(db) {
      db.exec(`CREATE TABLE identities(id INTEGER PRIMARY KEY, provider TEXT NOT NULL CHECK(provider IN ('google','apple')), subject TEXT NOT NULL,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, email TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, last_used_at INTEGER NOT NULL,
        UNIQUE(provider,subject), UNIQUE(user_id,provider));
      CREATE TABLE sign_in_flows(state_hash TEXT PRIMARY KEY, browser_hash TEXT NOT NULL, provider TEXT NOT NULL, nonce TEXT NOT NULL, verifier TEXT NOT NULL,
        role TEXT, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, answer TEXT, expires INTEGER NOT NULL);
      CREATE TABLE sign_in_pending(browser_hash TEXT PRIMARY KEY, kind TEXT NOT NULL, subject TEXT, email TEXT NOT NULL, vouched INTEGER NOT NULL, name TEXT NOT NULL,
        phone TEXT, role TEXT, expires INTEGER NOT NULL);
      CREATE TABLE phone_codes(id INTEGER PRIMARY KEY, phone TEXT NOT NULL, purpose TEXT NOT NULL, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        code_hash TEXT NOT NULL, sent_at INTEGER NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX phone_codes_recent ON phone_codes(phone,sent_at);
      ALTER TABLE users ADD COLUMN password_set INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE users ADD COLUMN phone_verified_at INTEGER;
      ALTER TABLE users ADD COLUMN phone_active_at INTEGER;
      CREATE UNIQUE INDEX phone_owner ON users(phone) WHERE phone_verified_at IS NOT NULL;
      CREATE TRIGGER phone_changed AFTER UPDATE OF phone ON users WHEN NEW.phone IS NOT OLD.phone AND NEW.phone_verified_at IS NOT NULL
        BEGIN UPDATE users SET phone_verified_at=NULL WHERE id=NEW.id; END;`);
    }
  },
  {
    name: 'when a subscription should start',
    up(db) { db.exec('ALTER TABLE requirements ADD COLUMN start_on TEXT'); }
  },
  {
    // From people who aren't signed in (src/business/contact.mjs).
    name: 'messages from the help page',
    up(db) {
      db.exec(`CREATE TABLE contact_messages(id INTEGER PRIMARY KEY, name TEXT NOT NULL, contact TEXT NOT NULL, message TEXT NOT NULL,
        created_at INTEGER NOT NULL, handled_at INTEGER, handled_by INTEGER REFERENCES users(id));
      CREATE INDEX contact_open ON contact_messages(id) WHERE handled_at IS NULL;`);
    }
  },
  {
    // The plan exactly as the family chose it, as JSON. Later changes to the plan don't change it.
    name: 'the terms a family chose',
    up(db) { db.exec('ALTER TABLE requirements ADD COLUMN plan_terms TEXT'); }
  },
  {
    // Subscriptions from before that kept a price in whole rupees. Where the plan has not been touched since the family
    // chose it, its terms are the ones they saw, so the exact price comes back. The rest can't be known and stay as they are.
    name: 'exact prices for earlier subscriptions',
    up(db) {
      db.exec(`UPDATE requirements SET plan_terms=(SELECT json_object('id',p.id,'revision',p.revision,'name',p.name,'includes',p.includes,'visits',p.visits,
          'visit_minutes',p.visit_minutes,'price_paise',p.price_paise,'period',p.period,'notice_days',p.notice_days) FROM plans p WHERE p.id=requirements.plan_id)
        WHERE plan_terms IS NULL AND EXISTS (SELECT 1 FROM plans p WHERE p.id=requirements.plan_id AND p.updated_at<unixepoch(requirements.created_at)*1000
          AND p.period=requirements.budget_unit AND abs(p.price_paise-requirements.budget*100)<=50)`);
    }
  },
  {
    // Forms that were already saved, so sending one again saves nothing (src/attempts.mjs).
    name: 'forms sent more than once',
    up(db) {
      db.exec(`CREATE TABLE attempts(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, attempt TEXT NOT NULL, kind TEXT NOT NULL, digest TEXT NOT NULL,
        created_at INTEGER NOT NULL, PRIMARY KEY(user_id,attempt,kind));
      CREATE INDEX attempts_age ON attempts(created_at);`);
    }
  },
  {
    // The number a payment was sent with stays with it for good, so an old form can never record it again.
    name: 'permanent payment numbers',
    up(db) {
      db.exec(`ALTER TABLE payments ADD COLUMN attempt TEXT;
      ALTER TABLE payouts ADD COLUMN attempt TEXT;
      CREATE UNIQUE INDEX payment_attempt ON payments(created_by,attempt) WHERE attempt IS NOT NULL;
      CREATE UNIQUE INDEX payout_attempt ON payouts(created_by,attempt) WHERE attempt IS NOT NULL;`);
    }
  },
  {
    // Answers to the household survey, without names or numbers (src/business/survey.mjs).
    name: 'household survey',
    up(db) {
      db.exec(`CREATE TABLE survey_answers(id INTEGER PRIMARY KEY AUTOINCREMENT, attempt TEXT NOT NULL UNIQUE, visit TEXT NOT NULL DEFAULT '', place TEXT NOT NULL DEFAULT '',
        module TEXT NOT NULL CHECK(module IN ('A','B','C')), language TEXT NOT NULL DEFAULT 'en', answers TEXT NOT NULL, created_at INTEGER NOT NULL)`);
    }
  },
  {
    // The 15 question survey has no groups, and people may leave their details to be added to Founding 100. SQLite can't
    // make a column optional, so the table is copied.
    name: 'survey details',
    up(db) {
      db.exec(`CREATE TABLE survey_copy(id INTEGER PRIMARY KEY AUTOINCREMENT, attempt TEXT NOT NULL UNIQUE, visit TEXT NOT NULL DEFAULT '', place TEXT NOT NULL DEFAULT '',
        module TEXT CHECK(module IN ('A','B','C')), language TEXT NOT NULL DEFAULT 'en', answers TEXT NOT NULL, created_at INTEGER NOT NULL,
        name TEXT NOT NULL DEFAULT '', home TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', agreed_at INTEGER);
      INSERT INTO survey_copy(id,attempt,visit,place,module,language,answers,created_at) SELECT id,attempt,visit,place,module,language,answers,created_at FROM survey_answers;
      DROP TABLE survey_answers;
      ALTER TABLE survey_copy RENAME TO survey_answers;`);
    }
  },
  {
    // Which survey was answered (public/surveys.js). Everything saved before this belongs to the first.
    name: 'second survey',
    up(db) {
      db.exec('ALTER TABLE survey_answers ADD COLUMN survey INTEGER NOT NULL DEFAULT 1');
    }
  },
  {
    // Families the team adds to Founding 100 themselves. They have no account until they claim the place with their card.
    name: 'founding families added by hand',
    up(db) {
      for (const column of ['added_name TEXT', 'added_email TEXT', 'address TEXT', 'added_by INTEGER', 'added_at TEXT']) db.exec('ALTER TABLE founding_invitations ADD COLUMN ' + column);
    }
  },
  {
    // Two people can share one subscription (src/relief.mjs). There is still only one main introduction for each request,
    // and nobody is introduced to the same one twice. Pay has its own table, because families read introductions.
    name: 'relief professionals',
    up(db) {
      db.exec(`ALTER TABLE enquiries ADD COLUMN relief_for INTEGER REFERENCES enquiries(id);
      DROP INDEX active_enquiry;
      CREATE UNIQUE INDEX active_enquiry ON enquiries(requirement_id) WHERE relief_for IS NULL AND status IN ('requested','accepted','family_accepted','connected');
      CREATE UNIQUE INDEX active_relief ON enquiries(requirement_id,professional_id) WHERE status IN ('requested','accepted','family_accepted','connected');
      CREATE INDEX relief_of ON enquiries(relief_for) WHERE relief_for IS NOT NULL;
      CREATE TABLE relief_pay(enquiry_id INTEGER PRIMARY KEY REFERENCES enquiries(id), pay_paise INTEGER NOT NULL CHECK(pay_paise>0), pay_unit TEXT NOT NULL CHECK(pay_unit IN ('visit','hour')));`);
    }
  },
  {
    // The price before the Founding 100 discount, and the discount, as they were when the terms were sent.
    name: 'founding discount on agreements',
    up(db) {
      db.exec(`ALTER TABLE agreements ADD COLUMN full_price_paise INTEGER;
      ALTER TABLE agreements ADD COLUMN discount_percent INTEGER;`);
    }
  },
  {
    // Written by the team. Empty means that Hindi readers get the English.
    name: 'plans and policies in Hindi',
    up(db) {
      for (const column of ['name_hi', 'summary_hi', 'includes_hi']) db.exec(`ALTER TABLE plans ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`);
      db.exec("ALTER TABLE policies ADD COLUMN body_hi TEXT NOT NULL DEFAULT ''");
    }
  },
  {
    // Agreements keep the notice both sides accepted.
    name: 'no notice period on plans for a single visit',
    up(db) { db.exec("UPDATE plans SET notice_days=NULL WHERE period='visit'"); }
  },
  {
    // Set when one price covers several months and is charged once. Empty means that the price repeats.
    name: 'packages of several months',
    up(db) {
      for (const table of ['plans', 'agreements']) db.exec(`ALTER TABLE ${table} ADD COLUMN months INTEGER CHECK(months BETWEEN 2 AND 12)`);
    }
  },
  {
    // Two services became one. Agreements keep the name the family accepted, and so do their receipts.
    name: 'babysitting and nanny services become babysitter',
    up(db) {
      const old = "category IN ('Babysitting','Nanny services')";
      for (const table of ['professionals', 'requirements', 'plans']) db.exec(`UPDATE ${table} SET category='Babysitter' WHERE ${old}`);
      // An area, or someone waiting, may have been listed for both.
      for (const table of ['open_areas', 'waiting_list']) db.exec(`UPDATE OR IGNORE ${table} SET category='Babysitter' WHERE ${old}; DELETE FROM ${table} WHERE ${old}`);
    }
  },
  {
    // Such as "Everyday help". Families choose between the kinds when a service has more than one.
    name: 'kinds of help on plans',
    up(db) {
      for (const column of ['kind', 'kind_hi']) db.exec(`ALTER TABLE plans ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`);
    }
  },
  {
    // What a refund was for (public/agreement-terms.js). Refunds recorded before this keep 0 in both, and count as before.
    name: 'what a refund was for',
    up(db) {
      for (const column of ['taken_off_paise', 'extra_paise']) db.exec(`ALTER TABLE payments ADD COLUMN ${column} INTEGER NOT NULL DEFAULT 0`);
    }
  },
  {
    // Amounts taken off what a family owes when no money goes back. Like payments, they are cancelled and never edited.
    name: 'amounts taken off a charge',
    up(db) {
      db.exec(`CREATE TABLE charge_reductions(
        id INTEGER PRIMARY KEY, agreement_id INTEGER NOT NULL REFERENCES agreements(id), amount_paise INTEGER NOT NULL CHECK(amount_paise>0), reason TEXT NOT NULL,
        created_by INTEGER NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL, void_reason TEXT, voided_by INTEGER REFERENCES users(id), voided_at INTEGER);
        CREATE INDEX charge_reductions_agreement ON charge_reductions(agreement_id)`);
    }
  },
  {
    // What a month costs a family that stops a package early. Empty for everything else, and for packages from before this.
    name: 'monthly price of a package',
    up(db) { db.exec('ALTER TABLE agreements ADD COLUMN monthly_price_paise INTEGER CHECK(monthly_price_paise>0)'); }
  }
];

export function migrate(db, list = migrations) {
  const current = db.prepare('PRAGMA user_version').get().user_version;
  if (current > list.length) {
    throw new Error(`Database schema version ${current} is newer than this release supports (${list.length}).`);
  }
  for (let version = current + 1; version <= list.length; version++) {
    db.exec('BEGIN IMMEDIATE');
    try {
      list[version - 1].up(db);
      db.exec(`PRAGMA user_version = ${version}`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw new Error(`Migration ${version} (${list[version - 1].name}) failed: ${error.message}`, { cause: error });
    }
  }
  return list.length;
}
