import { APP_CONFIG, DEFAULT_DRIVE_STRUCTURE } from '@/config/appConfig';
import type { DatabaseAdapter } from './client';

export const SEED_IDS = {
  settings: 'default-settings',
  profile: 'default-profile',
  catSantvani: 'cat-santvani',
  catBhajan: 'cat-bhajan',
  catLokgeet: 'cat-lokgeet',
  catGarba: 'cat-garba',
  catGazal: 'cat-gazal',
  catAarti: 'cat-aarti',
  catDhun: 'cat-dhun',
  catPrabhatiya: 'cat-prabhatiya',
  catParamparagat: 'cat-paramparagat',
  catOther: 'cat-other',
  catPerfAaj: 'cat-perf-aaj',
  catPerfSantvani: 'cat-perf-santvani',
  catPdfBhajan: 'cat-pdf-bhajan',
  catPdfSantvani: 'cat-pdf-santvani',
  favGroupBhajans: 'fav-grp-bhajans',
  favGroupSantvani: 'fav-grp-santvani',
  favGroupRaags: 'fav-grp-raags',
  favGroupMusic: 'fav-grp-music',
  favGroupPdfPages: 'fav-grp-pdf-pages',
  favGroupPerfLists: 'fav-grp-perf-lists',
};

export async function seedInitialData(db: DatabaseAdapter): Promise<void> {
  const existingSettings = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM app_settings WHERE id = ?',
    [SEED_IDS.settings]
  );
  if (existingSettings) {
    return;
  }

  const ts = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    // 1. User Profile & App Settings
    await db.runAsync(
      `INSERT OR IGNORE INTO user_profiles (id, name, stage_name, email, phone, bio, avatar_uri, default_tradition, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        SEED_IDS.profile,
        'Artist Profile',
        'Sur Sadhak',
        '',
        '',
        'Bhajan, Santvani & Hindustani Classical Vocalist',
        null,
        'Hindustani Classical & Gujarati Santvani',
        ts,
      ]
    );

    const defaultShortcuts = [
      'bhajan_library',
      'santvani_library',
      'pdf_books',
      'performance_lists',
      'music_library',
      'raag_database',
      'riyaz_studio',
      'tanpura',
      'metronome',
      'favorites',
      'poster_studio',
      'recent_activity',
    ];

    const defaultSyncModules = {
      bhajans: true,
      categories: true,
      pdf_books: true,
      performance_lists: true,
      music_library: true,
      raags: true,
      favorites: true,
      riyaz: true,
      posters: true,
      activity_logs: true,
      settings: true,
    };

    const defaultVisibleFields = [
      'alternateTitle',
      'poetWriter',
      'singer',
      'raagName',
      'thaat',
      'prahar',
      'scaleSur',
      'taal',
      'laya',
      'traditionalSource',
      'notes',
    ];

    const defaultReminders = {
      dailyRiyaz: { enabled: false, hour: 6, minute: 30 },
      scheduledPractice: { enabled: false },
      favoriteBhajanPractice: { enabled: false },
      currentPraharRaag: { enabled: false },
      pendingSync: { enabled: true },
      backupReminder: { enabled: true, intervalDays: 7 },
    };

    await db.runAsync(
      `INSERT OR IGNORE INTO app_settings (
        id, app_name, theme_mode, accent_palette, font_size_scale, gujarati_font,
        layout_density, timezone, preferred_tradition, default_sa_note, default_scale,
        default_tanpura_pitch_hz, default_metronome_bpm, default_volume,
        auto_sync_enabled, sync_wifi_only, sync_on_mobile_data, sync_paused,
        sync_modules_json, drive_root_folder_name, drive_folder_structure_json,
        shortcut_order_json, bhajan_visible_fields_json, notifications_enabled,
        reminder_config_json, app_lock_enabled, biometric_enabled, log_retention_days, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        SEED_IDS.settings,
        APP_CONFIG.defaultAppName,
        'system',
        'saffron',
        1.0,
        'noto_sans',
        'comfortable',
        APP_CONFIG.defaultTimezone,
        'Hindustani Classical',
        'C',
        'સફેદ 1 (C)',
        261.63,
        90,
        0.85,
        1,
        0,
        1,
        0,
        JSON.stringify(defaultSyncModules),
        DEFAULT_DRIVE_STRUCTURE.rootName,
        JSON.stringify(DEFAULT_DRIVE_STRUCTURE),
        JSON.stringify(defaultShortcuts),
        JSON.stringify(defaultVisibleFields),
        1,
        JSON.stringify(defaultReminders),
        0,
        0,
        90,
        ts,
      ]
    );

    // 2. Categories
    const categories: [string, string, string, string, string, string, string, number][] = [
      [SEED_IDS.catSantvani, 'Santvani', 'સંતવાણી', 'santvani', 'bhajan', '#EA580C', 'flame', 1],
      [SEED_IDS.catBhajan, 'Bhajan', 'ભજન', 'bhajan', 'bhajan', '#D97706', 'musical-notes', 2],
      [SEED_IDS.catLokgeet, 'Lokgeet', 'લોકગીત', 'lokgeet', 'bhajan', '#0F766E', 'leaf', 3],
      [SEED_IDS.catGarba, 'Garba', 'ગરબા', 'garba', 'bhajan', '#DC2626', 'sparkles', 4],
      [SEED_IDS.catGazal, 'Gazal', 'ગઝલ', 'gazal', 'bhajan', '#4338CA', 'moon', 5],
      [SEED_IDS.catAarti, 'Aarti', 'આરતી', 'aarti', 'bhajan', '#F59E0B', 'sunny', 6],
      [SEED_IDS.catDhun, 'Dhun', 'ધૂન', 'dhun', 'bhajan', '#7C3AED', 'infinite', 7],
      [SEED_IDS.catPrabhatiya, 'Prabhatiya', 'પ્રભાતિયા', 'prabhatiya', 'bhajan', '#0284C7', 'partly-sunny', 8],
      [SEED_IDS.catParamparagat, 'Traditional', 'પરંપરાગત ગીતો', 'paramparagat', 'bhajan', '#B45309', 'library', 9],
      [SEED_IDS.catOther, 'Other', 'અન્ય', 'other', 'bhajan', '#64748B', 'folder', 10],
      [SEED_IDS.catPerfAaj, 'Aaj No Karyakram', 'આજનો કાર્યક્રમ', 'aaj-no-karyakram', 'performance', '#EA580C', 'mic', 1],
      [SEED_IDS.catPerfSantvani, 'Santvani Karyakram', 'સંતવાણી કાર્યક્રમ', 'santvani-karyakram', 'performance', '#4338CA', 'sparkles', 2],
      [SEED_IDS.catPdfBhajan, 'Bhajan Books', 'ભજન સંગ્રહ', 'bhajan-books', 'pdf', '#D97706', 'book', 1],
      [SEED_IDS.catPdfSantvani, 'Santvani Books', 'સંતવાણી પુસ્તકો', 'santvani-books', 'pdf', '#EA580C', 'book', 2],
    ];

    for (const [id, name, guj, slug, kind, color, icon, order] of categories) {
      await db.runAsync(
        `INSERT OR IGNORE INTO categories (id, name, gujarati_name, slug, kind, color, icon, sort_order, is_default, created_at, updated_at, version, sync_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 1, 'synced')`,
        [id, name, guj, slug, kind, color, icon, order, ts, ts]
      );
    }

    // 3. Thaats
    const thaats: [string, string, string, string, string][] = [
      ['thaat-bilawal', 'Bilawal', 'બિલાવલ', 'S R G M P D N', 'All shuddha (natural) swaras'],
      ['thaat-kalyan', 'Kalyan', 'કલ્યાણ', 'S R G M# P D N', 'Teevra Madhyam (M#), serene evening mood'],
      ['thaat-khamaj', 'Khamaj', 'ખમાજ', 'S R G M P D n', 'Komal Nishad (n), light classical & devotional'],
      ['thaat-bhairav', 'Bhairav', 'ભૈરવ', 'S r G M P d N', 'Komal Rishabh & Dhaivat, solemn dawn mood'],
      ['thaat-kafi', 'Kafi', 'કાફી', 'S R g M P D n', 'Komal Gandhar & Nishad, expressive & folk'],
      ['thaat-asavari', 'Asavari', 'આસાવરી', 'S R g M P d n', 'Komal g, d, n; late morning pathos'],
      ['thaat-bhairavi', 'Bhairavi', 'ભૈરવી', 'S r g M P d n', 'All komal r, g, d, n; concluding devotional'],
      ['thaat-poorvi', 'Poorvi', 'પૂર્વી', 'S r G M# P d N', 'Dusk & sandhiprakash depth'],
      ['thaat-marwa', 'Marwa', 'મારવા', 'S r G M# P D N', 'Sunset contemplation'],
      ['thaat-todi', 'Todi', 'તોડી', 'S r g M# P d N', 'Late morning intensity'],
    ];

    for (const [id, name, guj, notes, desc] of thaats) {
      await db.runAsync(
        `INSERT OR IGNORE INTO thaats (id, name, gujarati_name, notes, description, created_at, updated_at, version, sync_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'synced')`,
        [id, name, guj, notes, desc, ts, ts]
      );
    }

    // 4. 8 Prahars (Editable day/night timetable)
    const prahars: [string, number, string, string, string, string, string, string, string, string][] = [
      ['prahar-1', 1, 'Pratham Prahar (Day)', 'પ્રથમ પ્રહર (સવાર)', 'Early Morning', '06:00', '09:00', 'sunrise', '#F59E0B', 'Dawn to morning (6 AM – 9 AM). Ideal for Bhairav, Bilawal, Prabhatiya.'],
      ['prahar-2', 2, 'Dwitiya Prahar (Day)', 'દ્વિતીય પ્રહર (પૂર્વાહ્ન)', 'Morning', '09:00', '12:00', 'sunny', '#EAB308', 'Late morning (9 AM – 12 PM). Ideal for Jaunpuri, Todi, Deshkar, Bilawal.'],
      ['prahar-3', 3, 'Tritiya Prahar (Day)', 'તૃતીય પ્રહર (બપોર)', 'Afternoon', '12:00', '15:00', 'partly-sunny', '#EA580C', 'Early afternoon (12 PM – 3 PM). Ideal for Sarang, Bhimpalasi.'],
      ['prahar-4', 4, 'Chaturtha Prahar (Day)', 'ચતુર્થ પ્રહર (સાંજ પૂર્વ)', 'Late Afternoon / Dusk', '15:00', '18:00', 'sunset', '#D97706', 'Late afternoon to sunset (3 PM – 6 PM). Ideal for Multani, Poorvi, Marwa.'],
      ['prahar-5', 5, 'Pratham Prahar (Night)', 'પ્રથમ પ્રહર (સંધ્યા)', 'Evening', '18:00', '21:00', 'moon', '#4338CA', 'Evening (6 PM – 9 PM). Ideal for Yaman, Bhopali, Kedar, Sandhya Aarti.'],
      ['prahar-6', 6, 'Dwitiya Prahar (Night)', 'દ્વિતીય પ્રહર (રાત્રિ)', 'Night', '21:00', '00:00', 'moon', '#312E81', 'Night (9 PM – 12 AM). Ideal for Bageshri, Desh, Khamaj, Santvani Mehfil.'],
      ['prahar-7', 7, 'Tritiya Prahar (Night)', 'તૃતીય પ્રહર (મધ્યરાત્રિ)', 'Late Night', '00:00', '03:00', 'sparkles', '#1E1B4B', 'Midnight to late night (12 AM – 3 AM). Ideal for Darbari Kanada, Malkauns.'],
      ['prahar-8', 8, 'Chaturtha Prahar (Night)', 'ચતુર્થ પ્રહર (બ્રહ્મ મુહૂર્ત)', 'Pre-Dawn', '03:00', '06:00', 'star', '#0F766E', 'Pre-dawn / Brahma Muhurat (3 AM – 6 AM). Ideal for Lalit, Sohani, Bhairavi.'],
    ];

    for (const [id, idx, name, guj, tod, start, end, icon, color, desc] of prahars) {
      await db.runAsync(
        `INSERT OR IGNORE INTO prahars (id, index_number, name, gujarati_name, time_of_day_label, start_time_24, end_time_24, icon_name, color_hex, description, created_at, updated_at, version, sync_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'synced')`,
        [id, idx, name, guj, tod, start, end, icon, color, desc, ts, ts]
      );
    }

    // 5. Classical Raags
    const raags: [string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, number][] = [
      ['raag-bhairav', 'Bhairav', 'ભૈરવ', 'भैरव', 'Bhairav', 'Sampurna-Sampurna', 'Dha (d)', 'Re (r)', 'S r G M P d N S\'', 'S\' N d P M G r S', 'G M d P, G M r S', '06:00 - 09:00', 'prahar-1', 'Pratham Prahar (Day)', 'Devotional & Solemn', 'Devotional', 'sunrise', '#F59E0B', 'A foundational morning raag evoking deep Bhakti and serenity. Commonly used in Prabhatiya and morning Bhajans.', 1],
      ['raag-bilawal', 'Alhaiya Bilawal', 'અલ્હૈયા બિલાવલ', 'अल्हैया बिलावल', 'Bilawal', 'Audav-Sampurna', 'Dha (D)', 'Ga (G)', 'S R G P D N S\'', 'S\' n D P, D n D P M G M R S', 'G R G P D N S\'', '06:00 - 09:00', 'prahar-1', 'Pratham Prahar (Day)', 'Peaceful & Bright', 'Classical', 'sunrise', '#EAB308', 'Bright morning raag with gentle komal Nishad touch in descent.', 0],
      ['raag-jaunpuri', 'Jaunpuri', 'જૌનપુરી', 'जौनपुरी', 'Asavari', 'Shadav-Sampurna', 'Dha (d)', 'Ga (g)', 'S R M P d n S\'', 'S\' n d P M g R S', 'R M P d P, n d P, M g R S', '09:00 - 12:00', 'prahar-2', 'Dwitiya Prahar (Day)', 'Devotional & Contemplative', 'Classical', 'sunny', '#F59E0B', 'Popular late-morning raag suited for classical bandish and traditional bhajans.', 0],
      ['raag-bhimpalasi', 'Bhimpalasi', 'ભીમપલાસી', 'भीमपलासी', 'Kafi', 'Audav-Sampurna', 'Ma (M)', 'Sa (S)', 'n S g M P n S\'', 'S\' n D P M g R S', 'n S g M P, g M g R S', '12:00 - 15:00', 'prahar-3', 'Tritiya Prahar (Day)', 'Tender & Devotional', 'Classical', 'partly-sunny', '#EA580C', 'Expressive afternoon raag deeply loved in Santvani and classical compositions.', 1],
      ['raag-multani', 'Multani', 'મુલતાની', 'मुलतानी', 'Todi', 'Audav-Sampurna', 'Pa (P)', 'Sa (S)', 'N S g M# P N S\'', 'S\' N d P M# g r S', 'N S M# g M# P, g r S', '15:00 - 18:00', 'prahar-4', 'Chaturtha Prahar (Day)', 'Introspective', 'Classical', 'sunset', '#D97706', 'Late afternoon sandhiprakash raag with rich resonance.', 0],
      ['raag-marwa', 'Marwa', 'મારવા', 'मारवा', 'Marwa', 'Shadav-Shadav', 'Re (r)', 'Dha (D)', 'N r G M# D N S\'', 'S\' N D M# G r S', 'D M# G r, G M# D N r S', '15:00 - 18:00', 'prahar-4', 'Chaturtha Prahar (Day)', 'Serene Dusk', 'Classical', 'sunset', '#B45309', 'Sunset raag emphasizing komal Rishabh and shuddha Dhaivat.', 0],
      ['raag-yaman', 'Yaman (Kalyan)', 'યમન', 'यमन', 'Kalyan', 'Sampurna-Sampurna', 'Ga (G)', 'Ni (N)', 'N R G M# D N S\'', 'S\' N D P M# G R S', 'N R G M# P, M# G R S', '18:00 - 21:00', 'prahar-5', 'Pratham Prahar (Night)', 'Peaceful & Auspicious', 'Devotional', 'moon', '#4338CA', 'Most beloved evening raag for Aarti, Bhajan Sandhya, and Riyaz.', 1],
      ['raag-bhopali', 'Bhopali', 'ભૂપાલી', 'भूपाली', 'Kalyan', 'Audav-Audav', 'Ga (G)', 'Dha (D)', 'S R G P D S\'', 'S\' D P G R S', 'G R S D S R G, P G D P G R S', '18:00 - 21:00', 'prahar-5', 'Pratham Prahar (Night)', 'Joyful & Pure', 'Devotional', 'moon', '#6366F1', 'Pentatonic evening raag widely used in Bhajans, Garba, and beginner Riyaz.', 1],
      ['raag-desh', 'Desh', 'દેશ', 'देश', 'Khamaj', 'Audav-Sampurna', 'Re (R)', 'Pa (P)', 'S R M P N S\'', 'S\' n D P M G R G N S', 'R M P N S\', n D P, M G R', '21:00 - 00:00', 'prahar-6', 'Dwitiya Prahar (Night)', 'Romantic & Patriotic', 'Devotional', 'moon', '#0F766E', 'Very popular night raag for Lokgeet, Santvani, and devotional songs.', 1],
      ['raag-bageshri', 'Bageshri', 'બાગેશ્રી', 'बागेश्री', 'Kafi', 'Audav-Sampurna', 'Ma (M)', 'Sa (S)', 'n S g M D n S\'', 'S\' n D M P D g M g R S', 'D n S M, g M D n D M, g R S', '21:00 - 00:00', 'prahar-6', 'Dwitiya Prahar (Night)', 'Longing & Devotion', 'Classical', 'moon', '#312E81', 'Graceful night raag with emphasis on Madhyam and Dhaivat.', 0],
      ['raag-darbari', 'Darbari Kanada', 'દરબારી કાનડા', 'दरबारी कानड़ा', 'Asavari', 'Sampurna-Sampurna', 'Re (R)', 'Pa (P)', 'S R g M P d n S\'', 'S\' d n P M P g M R S', 'R g~ R S, d n S, M P d n S\'', '00:00 - 03:00', 'prahar-7', 'Tritiya Prahar (Night)', 'Majestic & Deep', 'Classical', 'sparkles', '#1E1B4B', 'Majestic late-night raag with slow andolan on komal Gandhar.', 0],
      ['raag-malkauns', 'Malkauns', 'માલકૌંસ', 'मालकौंस', 'Bhairavi', 'Audav-Audav', 'Ma (M)', 'Sa (S)', 'S g M d n S\'', 'S\' n d M g S', 'g M d n d M, g M g S', '00:00 - 03:00', 'prahar-7', 'Tritiya Prahar (Night)', 'Meditative & Energetic', 'Devotional', 'sparkles', '#7C3AED', 'Deep pentatonic midnight raag often used in meditative Santvani.', 0],
      ['raag-bhairavi', 'Bhairavi', 'ભૈરવી', 'भैरवी', 'Bhairavi', 'Sampurna-Sampurna', 'Ma (M)', 'Sa (S)', 'S r g M P d n S\'', 'S\' n d P M g r S', 'g M d P, g M r S', '03:00 - 06:00 / Concluding', 'prahar-8', 'Chaturtha Prahar (Night)', 'Devotional & Surrender', 'Devotional', 'star', '#0F766E', 'Traditionally concluding raag of Santvani & classical concerts; deeply emotional.', 1],
    ];

    for (const [id, name, guj, hin, thaat, jaati, vadi, samvadi, aaroh, avaroh, pakad, time, pid, pname, mood, cat, icon, color, desc, fav] of raags) {
      await db.runAsync(
        `INSERT OR IGNORE INTO raags (
          id, name, gujarati_name, hindi_name, thaat, jaati, vadi, samvadi,
          aaroh, avaroh, pakad, singing_time, prahar_id, prahar_name,
          mood_rasa, category, icon_key, color_hex, description,
          special_characteristics, riyaz_notes, is_favorite,
          created_at, updated_at, version, sync_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, ?, ?, 1, 'synced')`,
        [id, name, guj, hin, thaat, jaati, vadi, samvadi, aaroh, avaroh, pakad, time, pid, pname, mood, cat, icon, color, desc, fav, ts, ts]
      );

      await db.runAsync(
        `INSERT OR IGNORE INTO raag_prahar_mappings (id, raag_id, prahar_id, tradition, priority, notes, created_at, updated_at, version, sync_status)
         VALUES (?, ?, ?, 'Hindustani Classical', 1, '', ?, ?, 1, 'synced')`,
        [`map-${id}-${pid}`, id, pid, ts, ts]
      );
    }

    // 6. Seed Bhajans & Santvani
    const bhajans: {
      id: string;
      entryType: 'bhajan' | 'song' | 'santvani';
      title: string;
      alt: string;
      guj: string;
      hin: string;
      catId: string;
      poet: string;
      raagId: string;
      raagName: string;
      thaat: string;
      prahar: string;
      scale: string;
      taal: string;
      laya: string;
      fav: number;
      tags: string[];
    }[] = [
      {
        id: 'bhajan-vaishnav-jan',
        entryType: 'bhajan',
        title: 'વૈષ્ણવ જન તો તેને રે કહીએ',
        alt: 'Vaishnav Jan To Tene Kahiye',
        guj: 'વૈષ્ણવ જન તો તેને રે કહીએ, જે પીડ પરાઈ જાણે રે,\nપરદુઃખે ઉપકાર કરે તોયે, મન અભિમાન ન આણે રે.\n\nસકળ લોકમાં સહુને વંદે, નિંદા ન કરે કેની રે,\nવાચ કાછ મન નિશ્ચળ રાખે, ધન ધન જનની તેની રે.\n\nસમદૃષ્ટિ ને તૃષ્ણા ત્યાગી, પરસ્ત્રી જેને માત રે,\nજિહ્વા થકી અસત્ય ન બોલે, પરધન નવ ઝાલે હાથ રે.\n\nમોહ માયા વ્યાપે નહિ જેને, દૃઢ વૈરાગ્ય જેના મનમાં રે,\nરામનામ શું તાળી રે લાગી, સકળ તીરથ તેના તનમાં રે.',
        hin: 'वैष्णव जन तो तेने कहिये, जे पीड़ पराई जाने रे।',
        catId: SEED_IDS.catBhajan,
        poet: 'Narsinh Mehta (નરસિંહ મહેતા)',
        raagId: 'raag-khamaj' in {} ? 'raag-desh' : 'raag-desh',
        raagName: 'Desh / Khamaj',
        thaat: 'Khamaj',
        prahar: 'Dwitiya Prahar (Night)',
        scale: 'C# / કાળી 1',
        taal: 'Kaharva (8 Beats)',
        laya: 'Madhya',
        fav: 1,
        tags: ['Narsinh Mehta', 'Morning/Evening', 'Classic'],
      },
      {
        id: 'bhajan-jagne-jadva',
        entryType: 'bhajan',
        title: 'જાગને જાદવા કૃષ્ણ ગોવાળિયા',
        alt: 'Jaagne Jaadava Krishna Govaliya',
        guj: 'જાગને જાદવા કૃષ્ણ ગોવાળિયા,\nતુજ વિના ધેનમાં કોણ જાશે?\nત્રણસેં ને સાઠ ગોવાળ ટોળે મળ્યા,\nવડો રે ગોવાળિયો કોણ થાશે?\n\nદહીં તણાં દહીંથરાં ઘી તણાં ઘેબરાં,\nકઢિયેલ દૂધ તે કોણ પીશે?\nહરિ તાર્યો હાથીયો કાળી નાગ નાથિયો,\nભૂમિનો ભાર તે કોણ વહેશે?\n\nજમુનાને તીરે ગૌધણ ચરાવતાં,\nમધુરી મોરલી કોણ વાશે?\nભણે નરસૈંયો તારા ગુણ ગાઈ રીઝિયે,\nબૂડતાં બાંયડી કોણ સાહેશે?',
        hin: '',
        catId: SEED_IDS.catPrabhatiya,
        poet: 'Narsinh Mehta (નરસિંહ મહેતા)',
        raagId: 'raag-bhairav',
        raagName: 'Bhairav',
        thaat: 'Bhairav',
        prahar: 'Pratham Prahar (Day)',
        scale: 'D / સફેદ 2',
        taal: 'Dadra (6 Beats)',
        laya: 'Madhya',
        fav: 1,
        tags: ['Prabhatiya', 'Morning', 'Krishna'],
      },
      {
        id: 'bhajan-maro-helo',
        entryType: 'santvani',
        title: 'મારો હેલો સાંભળો રામાપીર',
        alt: 'Maro Helo Sambhalo Ramapir',
        guj: 'મારો હેલો સાંભળો રામાપીર,\nહે જી મેં તો અરજ કરી છે અપાર...\nમારો હેલો સાંભળો રામાપીર.\n\nરણુજાના રાય તમે દુઃખડા હરનારા,\nભક્તોના બેલી છો તારણહારા,\nલાજ રાખજો મોરા નાથ...\nમારો હેલો સાંભળો રામાપીર.',
        hin: '',
        catId: SEED_IDS.catSantvani,
        poet: 'Paramparagat Santvani',
        raagId: 'raag-bhairavi',
        raagName: 'Bhairavi',
        thaat: 'Bhairavi',
        prahar: 'Chaturtha Prahar (Night)',
        scale: 'D# / કાળી 2',
        taal: 'Bhajani Theka (8 Beats)',
        laya: 'Madhya-Drut',
        fav: 1,
        tags: ['Ramapir', 'Santvani', 'Live Favorite'],
      },
      {
        id: 'bhajan-payoji-maine',
        entryType: 'bhajan',
        title: 'पायो जी मैंने राम रतन धन पायो',
        alt: 'Payoji Maine Ram Ratan Dhan Payo',
        guj: 'પાયો જી મૈંને રામ રતન ધન પાયો...\nવસ્તુ અમોલિક દી મેરે સતગુરુ, કિરપા કર અપનાયો.\nજનમ જનમ કી પૂંજી પાયી, જગ મેં સભી ખોવાયો.\nખરચે ન ખૂટે, ચોર ન લૂટે, દિન દિન બઢત સવાયો.\nસત કી નાવ ખેવટિયા સતગુરુ, ભવસાગર તર આયો.\nમીરાં કે પ્રભુ ગિરિધર નાગર, હરખ હરખ જસ ગાયો.',
        hin: 'पायो जी मैंने राम रतन धन पायो।\nवस्तु अमोलिक दी मेरे सतगुरु, किरपा कर अपनायो।\nजनम जनम की पूंजी पायी, जग में सभी खोवायो।\nखरचे न खूटे, चोर न लूटे, दिन दिन बढ़त सवायो।\nसत की नाव खेवटिया सतगुरु, भवसागर तर आयो।\nमीरा के प्रभु गिरिधर नागर, हरख हरख जस गायो।',
        catId: SEED_IDS.catBhajan,
        poet: 'Sant Mirabai (મીરાંબાઈ)',
        raagId: 'raag-yaman',
        raagName: 'Yaman (Kalyan)',
        thaat: 'Kalyan',
        prahar: 'Pratham Prahar (Night)',
        scale: 'C / સફેદ 1',
        taal: 'Kaharva (8 Beats)',
        laya: 'Madhya',
        fav: 1,
        tags: ['Mirabai', 'Hindi', 'Yaman'],
      },
      {
        id: 'bhajan-bhajan-kare-te',
        entryType: 'santvani',
        title: 'ભજન કરે તે જીતે રે મનવા',
        alt: 'Bhajan Kare Te Jeete Re Manva',
        guj: 'ભજન કરે તે જીતે રે મનવા,\nભજન વિના નવ પાર રે...\n\nસંત સમાગમ નિત્ય કરી લે,\nગુરુ ચરણોમાં શીશ ધરી લે,\nભવસાગર તરી જાય રે મનવા,\nભજન કરે તે જીતે.',
        hin: '',
        catId: SEED_IDS.catSantvani,
        poet: 'Santvani Parampara',
        raagId: 'raag-desh',
        raagName: 'Desh',
        thaat: 'Khamaj',
        prahar: 'Dwitiya Prahar (Night)',
        scale: 'C# / કાળી 1',
        taal: 'Kaharva (8 Beats)',
        laya: 'Madhya',
        fav: 0,
        tags: ['Santvani', 'Satsang'],
      },
      {
        id: 'bhajan-aaj-na-garba',
        entryType: 'song',
        title: 'તારા વિના શ્યામ મને એકલડું લાગે',
        alt: 'Tara Vina Shyam Mane Ekaldu Lage',
        guj: 'તારા વિના શ્યામ મને એકલડું લાગે,\nરાસ રમવાને વહેલો આવજે...\nશરદ પૂનમની રાતડીએ ચાંદલિયો ખીલ્યો,\nરાસ રમવાને વહેલો આવજે.',
        hin: '',
        catId: SEED_IDS.catGarba,
        poet: 'Traditional Gujarati Garba',
        raagId: 'raag-bhopali',
        raagName: 'Bhopali',
        thaat: 'Kalyan',
        prahar: 'Pratham Prahar (Night)',
        scale: 'D / સફેદ 2',
        taal: 'Hinch / Garba (6 Beats)',
        laya: 'Drut',
        fav: 0,
        tags: ['Garba', 'Navratri', 'Krishna'],
      },
    ];

    for (const b of bhajans) {
      await db.runAsync(
        `INSERT OR IGNORE INTO bhajans (
          id, entry_type, title, alternate_title, gujarati_lyrics, hindi_lyrics, other_lyrics,
          category_id, description, poet_writer, singer, traditional_source,
          raag_id, raag_name, thaat, prahar, scale_sur, taal, laya,
          tags_json, is_favorite, created_at, updated_at, version, sync_status
        ) VALUES (?, ?, ?, ?, ?, ?, '', ?, '', ?, '', 'Traditional', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'synced')`,
        [
          b.id,
          b.entryType,
          b.title,
          b.alt,
          b.guj,
          b.hin,
          b.catId,
          b.poet,
          b.raagId,
          b.raagName,
          b.thaat,
          b.prahar,
          b.scale,
          b.taal,
          b.laya,
          JSON.stringify(b.tags),
          b.fav,
          ts,
          ts,
        ]
      );
    }

    // 7. Favorite Groups
    const favGroups: [string, string, string, string, number][] = [
      [SEED_IDS.favGroupBhajans, 'Favorite Bhajans', 'heart', '#EA580C', 1],
      [SEED_IDS.favGroupSantvani, 'Favorite Santvani', 'flame', '#D97706', 2],
      [SEED_IDS.favGroupRaags, 'Favorite Raags', 'musical-notes', '#4338CA', 3],
      [SEED_IDS.favGroupMusic, 'Favorite Music', 'disc', '#0F766E', 4],
      [SEED_IDS.favGroupPdfPages, 'Favorite PDF Pages', 'bookmark', '#B45309', 5],
      [SEED_IDS.favGroupPerfLists, 'Favorite Performance Lists', 'mic', '#7C3AED', 6],
    ];

    for (const [id, name, icon, color, order] of favGroups) {
      await db.runAsync(
        `INSERT OR IGNORE INTO favorite_groups (id, name, icon, color, sort_order, is_default, created_at, updated_at, version, sync_status)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?, 1, 'synced')`,
        [id, name, icon, color, order, ts, ts]
      );
    }

    // 8. Starter Performance List
    await db.runAsync(
      `INSERT OR IGNORE INTO performance_lists (id, title, category_id, category_name, subcategory_name, description, cover_color, cover_icon, venue, estimated_minutes, sort_order, is_archived, is_favorite, created_at, updated_at, version, sync_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 1, ?, ?, 1, 'synced')`,
      [
        'perf-aaj-karyakram',
        'સાંજનો સત્સંગ — આજનો કાર્યક્રમ',
        SEED_IDS.catPerfAaj,
        'આજનો કાર્યક્રમ',
        'Evening Satsang',
        'Evening Bhajan & Santvani setlist ready for stage use.',
        '#EA580C',
        'mic',
        'Satsang Hall',
        45,
        ts,
        ts,
      ]
    );

    const perfItems: [string, string, number, string, string, string, string, string, string, string][] = [
      ['pitem-1', 'bhajan', 1, 'પાયો જી મૈંને રામ રતન ધન પાયો', 'ભજન', 'Bhajan Library', 'bhajan-payoji-maine', 'Yaman (Kalyan)', 'Pratham Prahar (Night)', 'C / સફેદ 1'],
      ['pitem-2', 'bhajan', 2, 'વૈષ્ણવ જન તો તેને રે કહીએ', 'ભજન', 'Bhajan Library', 'bhajan-vaishnav-jan', 'Desh / Khamaj', 'Dwitiya Prahar (Night)', 'C# / કાળી 1'],
      ['pitem-3', 'santvani', 3, 'મારો હેલો સાંભળો રામાપીર', 'સંતવાણી', 'Santvani Library', 'bhajan-maro-helo', 'Bhairavi', 'Chaturtha Prahar (Night)', 'D# / કાળી 2'],
    ];
    for (const [id, kind, seq, title, catName, src, bId, raag, prahar, scale] of perfItems) {
      await db.runAsync(
        `INSERT OR IGNORE INTO performance_list_items (id, performance_list_id, item_kind, sequence_number, title, category_name, source_label, bhajan_id, raag_name, prahar, scale_sur, estimated_minutes, notes, is_favorite, created_at, updated_at, version, sync_status)
         VALUES (?, 'perf-aaj-karyakram', ?, ?, ?, ?, ?, ?, ?, ?, ?, 8, '', 0, ?, ?, 1, 'synced')`,
        [id, kind, seq, title, catName, src, bId, raag, prahar, scale, ts, ts]
      );
    }

    // 9. Tanpura & Metronome Presets
    await db.runAsync(
      `INSERT OR IGNORE INTO tanpura_presets (id, name, sa_note_index, octave, fine_cents, pattern, timbre, volume, gender_preset, created_at, updated_at, version, sync_status)
       VALUES
       ('tanpura-male-c', 'Male Concert (Sa = C / સફેદ 1)', 0, 3, 0, 'Sa-Pa', 'classical_warm', 0.85, 'male', ?, ?, 1, 'synced'),
       ('tanpura-male-cs', 'Male C# (કાળી 1)', 1, 3, 0, 'Sa-Pa', 'deep_concert', 0.85, 'male', ?, ?, 1, 'synced'),
       ('tanpura-female-g', 'Female G# (કાળી 4)', 8, 3, 0, 'Sa-Pa', 'classical_warm', 0.85, 'female', ?, ?, 1, 'synced'),
       ('tanpura-female-a', 'Female A (સફેદ 6)', 9, 3, 0, 'Sa-Ma', 'bright_harmonium', 0.85, 'female', ?, ?, 1, 'synced')`,
      [ts, ts, ts, ts, ts, ts, ts, ts]
    );

    await db.runAsync(
      `INSERT OR IGNORE INTO metronome_presets (id, name, bpm, beats_per_bar, time_signature, sound_type, accent_first_beat, volume, created_at, updated_at, version, sync_status)
       VALUES
       ('metro-bhajan-8', 'Bhajani Theka (8/8)', 96, 8, '8/8', 'tabla_dhin', 1, 0.9, ?, ?, 1, 'synced'),
       ('metro-dadra-6', 'Dadra / Garba (6/8)', 110, 6, '6/8', 'tabla_dhin', 1, 0.9, ?, ?, 1, 'synced'),
       ('metro-teentaal-4', 'Madhya Laya (4/4)', 84, 4, '4/4', 'wooden_tok', 1, 0.85, ?, ?, 1, 'synced')`,
      [ts, ts, ts, ts, ts, ts]
    );

    // 10. Riyaz Routines
    await db.runAsync(
      `INSERT OR IGNORE INTO riyaz_routines (id, title, focus_type, target_minutes, raag_id, tanpura_pitch, metronome_bpm, notes, is_favorite, created_at, updated_at, version, sync_status)
       VALUES
       ('routine-kharaj', 'Morning Kharaj & Mandra Saptak', 'warmup', 20, 'raag-bhairav', 'C', 70, 'Long Sa breath holds + slow Mandra Nishad/Dhaivat', 1, ?, ?, 1, 'synced'),
       ('routine-yaman-alankar', 'Evening Raag Yaman & Alankar', 'raag', 30, 'raag-yaman', 'C#', 88, '5 Alankars in Bilawal & Yaman, followed by Sargam', 1, ?, ?, 1, 'synced'),
       ('routine-santvani', 'Santvani Stage Rehearsal', 'bhajan', 25, 'raag-bhairavi', 'D#', 96, 'Voice projection + Bhajan transitions', 0, ?, ?, 1, 'synced')`,
      [ts, ts, ts, ts, ts, ts]
    );

    // 11. Poster Templates
    const templates: [string, string, string, string, string, [string, string], object[], object][] = [
      [
        'tpl-santvani-royal',
        'Royal Santvani Night',
        'santvani',
        'ig_portrait',
        '#1E1B4B',
        ['#1E1B4B', '#7C2D12'],
        [
          { id: 'l-border', type: 'border', name: 'Gold Frame', x: 3, y: 3, width: 94, height: 94, rotation: 0, opacity: 0.9, visible: true, strokeColor: '#F59E0B', strokeWidth: 2 },
          { id: 'l-motif1', type: 'motif', name: 'Jyot Diya', x: 42, y: 5, width: 16, height: 10, rotation: 0, opacity: 1, visible: true, motifId: 'jyot_diya', color: '#FBBF24' },
          { id: 'l-title', type: 'text', name: 'Program Title', x: 8, y: 16, width: 84, height: 14, rotation: 0, opacity: 1, visible: true, text: 'ભવ્ય સંતવાણી મહોત્સવ', fontSize: 28, fontFamily: 'noto_serif_gujarati', color: '#FCD34D', align: 'center' },
          { id: 'l-artist', type: 'text', name: 'Artist Name', x: 10, y: 58, width: 80, height: 10, rotation: 0, opacity: 1, visible: true, text: 'કલાકાર: સુર સાધક', fontSize: 22, fontFamily: 'noto_sans_gujarati', color: '#FFFFFF', align: 'center' },
          { id: 'l-motif2', type: 'motif', name: 'Harmonium', x: 12, y: 74, width: 18, height: 12, rotation: 0, opacity: 0.9, visible: true, motifId: 'harmonium', color: '#FDBA74' },
          { id: 'l-motif3', type: 'motif', name: 'Tabla', x: 70, y: 74, width: 18, height: 12, rotation: 0, opacity: 0.9, visible: true, motifId: 'tabla', color: '#FDBA74' },
          { id: 'l-venue', type: 'text', name: 'Venue & Time', x: 8, y: 86, width: 84, height: 10, rotation: 0, opacity: 1, visible: true, text: 'રાત્રે 9:00 કલાકે • સત્સંગ હોલ', fontSize: 15, fontFamily: 'noto_sans_gujarati', color: '#FDE68A', align: 'center' },
        ],
        {
          artistName: 'સુર સાધક',
          programTitle: 'ભવ્ય સંતવાણી મહોત્સવ',
          eventDate: '2026-12-15',
          gujaratiDate: 'માગશર સુદ ૬',
          dayName: 'મંગળવાર',
          venue: 'શ્રી સત્સંગ હોલ',
          address: 'ગાંધી રોડ, ગુજરાત',
          startTime: '9:00 PM',
          jyotPragatyaTime: '8:30 PM',
          santvaniStartTime: '9:00 PM',
          guestNames: 'સંત શ્રી અને ભજન મંડળ',
          contactNumber: '+91 98765 00000',
          socialHandle: '@sursangrah',
        },
      ],
      [
        'tpl-ramapir-saffron',
        'Ramapir Bhajan Sandhya',
        'ramapir',
        'ig_portrait',
        '#7C2D12',
        ['#9A3412', '#1E1B4B'],
        [
          { id: 'r-border', type: 'border', name: 'Saffron Border', x: 4, y: 4, width: 92, height: 92, rotation: 0, opacity: 0.95, visible: true, strokeColor: '#FDBA74', strokeWidth: 2 },
          { id: 'r-flag', type: 'motif', name: 'Saffron Flag', x: 42, y: 6, width: 16, height: 10, rotation: 0, opacity: 1, visible: true, motifId: 'saffron_flag', color: '#FB923C' },
          { id: 'r-title', type: 'text', name: 'Title', x: 8, y: 18, width: 84, height: 15, rotation: 0, opacity: 1, visible: true, text: 'રામાપીર ભજન સંધ્યા', fontSize: 28, fontFamily: 'noto_serif_gujarati', color: '#FEF3C7', align: 'center' },
          { id: 'r-ektaro', type: 'motif', name: 'Ektaro', x: 40, y: 36, width: 20, height: 16, rotation: 0, opacity: 0.9, visible: true, motifId: 'ektaro', color: '#FDE68A' },
          { id: 'r-artist', type: 'text', name: 'Artist', x: 10, y: 60, width: 80, height: 10, rotation: 0, opacity: 1, visible: true, text: 'ગાયક: સુર સાધક મંડળ', fontSize: 20, fontFamily: 'noto_sans_gujarati', color: '#FFFFFF', align: 'center' },
          { id: 'r-date', type: 'text', name: 'Date & Jyot', x: 10, y: 78, width: 80, height: 12, rotation: 0, opacity: 1, visible: true, text: 'જ્યોત પ્રાગટ્ય: રાત્રે 8:30 • સંતવાણી: 9:00', fontSize: 14, fontFamily: 'noto_sans_gujarati', color: '#FED7AA', align: 'center' },
        ],
        {
          artistName: 'સુર સાધક મંડળ',
          programTitle: 'રામાપીર ભજન સંધ્યા',
          eventDate: '2026-12-20',
          gujaratiDate: 'માગશર સુદ ૧૧',
          dayName: 'રવિવાર',
          venue: 'રામદેવપીર મંદિર ચોક',
          address: 'સૌરાષ્ટ્ર',
          startTime: '9:00 PM',
          jyotPragatyaTime: '8:30 PM',
          santvaniStartTime: '9:00 PM',
          guestNames: 'સર્વ ધર્મપ્રેમી જનતા',
          contactNumber: '',
          socialHandle: '',
        },
      ],
      [
        'tpl-garba-fest',
        'Garba & Lokgeet Utsav',
        'garba',
        'square',
        '#7F1D1D',
        ['#991B1B', '#D97706'],
        [
          { id: 'g-border', type: 'border', name: 'Festive Border', x: 3, y: 3, width: 94, height: 94, rotation: 0, opacity: 0.95, visible: true, strokeColor: '#FDE047', strokeWidth: 3 },
          { id: 'g-manjira', type: 'motif', name: 'Manjira', x: 42, y: 7, width: 16, height: 12, rotation: 0, opacity: 1, visible: true, motifId: 'manjira', color: '#FDE047' },
          { id: 'g-title', type: 'text', name: 'Garba Title', x: 8, y: 24, width: 84, height: 16, rotation: 0, opacity: 1, visible: true, text: 'શરદ પૂનમ ગરબા મહોત્સવ', fontSize: 26, fontFamily: 'noto_serif_gujarati', color: '#FFFFFF', align: 'center' },
          { id: 'g-artist', type: 'text', name: 'Artist', x: 10, y: 55, width: 80, height: 12, rotation: 0, opacity: 1, visible: true, text: 'લોકગાયક & ગરબા ગ્રુપ', fontSize: 20, fontFamily: 'noto_sans_gujarati', color: '#FEF08A', align: 'center' },
          { id: 'g-venue', type: 'text', name: 'Details', x: 10, y: 78, width: 80, height: 12, rotation: 0, opacity: 1, visible: true, text: 'રાત્રે 8:30 થી • પાર્ટી પ્લોટ', fontSize: 15, fontFamily: 'noto_sans_gujarati', color: '#FFFFFF', align: 'center' },
        ],
        {
          artistName: 'લોકગાયક મંડળ',
          programTitle: 'શરદ પૂનમ ગરબા મહોત્સવ',
          eventDate: '2026-12-24',
          gujaratiDate: 'પૂનમ',
          dayName: 'ગુરુવાર',
          venue: 'ઉત્સવ ગ્રાઉન્ડ',
          address: 'અમદાવાદ',
          startTime: '8:30 PM',
          jyotPragatyaTime: '8:00 PM',
          santvaniStartTime: '',
          guestNames: '',
          contactNumber: '',
          socialHandle: '',
        },
      ],
      [
        'tpl-artist-promo',
        'Artist Live Concert Story',
        'artist_promo',
        'ig_story',
        '#0F172A',
        ['#0F172A', '#312E81'],
        [
          { id: 'a-border', type: 'border', name: 'Studio Frame', x: 4, y: 4, width: 92, height: 92, rotation: 0, opacity: 0.85, visible: true, strokeColor: '#F59E0B', strokeWidth: 2 },
          { id: 'a-bell', type: 'motif', name: 'Bell', x: 43, y: 6, width: 14, height: 8, rotation: 0, opacity: 1, visible: true, motifId: 'temple_bell', color: '#FBBF24' },
          { id: 'a-title', type: 'text', name: 'Headline', x: 8, y: 16, width: 84, height: 12, rotation: 0, opacity: 1, visible: true, text: 'LIVE BHAJAN & CLASSICAL', fontSize: 24, fontFamily: 'system_bold', color: '#FCD34D', align: 'center' },
          { id: 'a-name', type: 'text', name: 'Artist', x: 8, y: 58, width: 84, height: 10, rotation: 0, opacity: 1, visible: true, text: 'Sur Sadhak — Vocal & Harmonium', fontSize: 20, fontFamily: 'system_serif', color: '#FFFFFF', align: 'center' },
          { id: 'a-contact', type: 'text', name: 'Booking', x: 10, y: 84, width: 80, height: 8, rotation: 0, opacity: 1, visible: true, text: 'For Live Programs & Santvani Bookings', fontSize: 14, fontFamily: 'system_bold', color: '#CBD5E1', align: 'center' },
        ],
        {
          artistName: 'Sur Sadhak',
          programTitle: 'Live Bhajan & Classical',
          eventDate: '',
          gujaratiDate: '',
          dayName: '',
          venue: 'Available for Live Events',
          address: 'India & Worldwide',
          startTime: '',
          jyotPragatyaTime: '',
          santvaniStartTime: '',
          guestNames: '',
          contactNumber: '+91 98765 00000',
          socialHandle: '@sursangrah',
        },
      ],
    ];

    for (const [id, name, cat, fmt, bg, grad, layers, fields] of templates) {
      await db.runAsync(
        `INSERT OR IGNORE INTO poster_templates (id, name, category, format_id, background_color, gradient_colors_json, layers_json, default_event_fields_json, created_at, updated_at, version, sync_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'synced')`,
        [id, name, cat, fmt, bg, JSON.stringify(grad), JSON.stringify(layers), JSON.stringify(fields), ts, ts]
      );
    }
  });
}
