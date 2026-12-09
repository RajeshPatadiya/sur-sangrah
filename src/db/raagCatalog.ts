import type { DatabaseAdapter } from './client';

export type RaagSeedTuple = [
  id: string,
  name: string,
  guj: string,
  hin: string,
  thaat: string,
  jaati: string,
  vadi: string,
  samvadi: string,
  aaroh: string,
  avaroh: string,
  pakad: string,
  singingTime: string,
  praharId: string,
  praharName: string,
  moodRasa: string,
  category: string,
  iconKey: string,
  colorHex: string,
  description: string,
  isFavorite: number,
];

/**
 * Curated 8-Prahar Hindustani & Gujarati Santvani Raag Catalog (11-12+ Raags per Prahar).
 */
export const EXTENDED_RAAG_CATALOG: RaagSeedTuple[] = [
  // ================= PRAHAR 1 (06:00 - 09:00) Early Morning =================
  ['raag-bhairav', 'Bhairav', 'ભૈરવ', 'भैरव', 'Bhairav', 'Sampurna-Sampurna', 'Dha (d)', 'Re (r)', 'S r G M P d N S\'', 'S\' N d P M G r S', 'G M d P, G M r S', '06:00 - 09:00', 'prahar-1', 'Pratham Prahar (Day)', 'Devotional & Solemn', 'Devotional', 'sunrise', '#F59E0B', 'Foundational morning raag evoking deep Bhakti; core to Prabhatiya.', 1],
  ['raag-bilawal', 'Alhaiya Bilawal', 'અલ્હૈયા બિલાવલ', 'अल्हैया बिलावल', 'Bilawal', 'Audav-Sampurna', 'Dha (D)', 'Ga (G)', 'S R G P D N S\'', 'S\' n D P, D n D P M G M R S', 'G R G P D N S\'', '06:00 - 09:00', 'prahar-1', 'Pratham Prahar (Day)', 'Peaceful & Bright', 'Classical', 'sunrise', '#EAB308', 'Bright morning raag with gentle komal Nishad touch in descent.', 0],
  ['raag-ahir-bhairav', 'Ahir Bhairav', 'અહિર ભૈરવ', 'अहिर भैरव', 'Bhairav', 'Sampurna-Sampurna', 'Ma (M)', 'Sa (S)', 'S r G M P D n S\'', 'S\' n D P M G r S', 'S r G M, G M R S, D n S\'', '06:00 - 09:00', 'prahar-1', 'Pratham Prahar (Day)', 'Devotional & Pathos', 'Devotional', 'sunrise', '#F59E0B', 'Blend of Bhairav & Kafi deeply loved in morning Santvani and Prabhatiya.', 1],
  ['raag-ramkali', 'Ramkali', 'રામકલી', 'रामकली', 'Bhairav', 'Sampurna-Sampurna', 'Dha (d)', 'Re (r)', 'S r G M P d N S\'', 'S\' N d P M# P d n d P M G r S', 'G M d P, M# P d n d P', '06:00 - 09:00', 'prahar-1', 'Pratham Prahar (Day)', 'Serene & Devotional', 'Devotional', 'sunrise', '#D97706', 'Morning Bhairav family raag featured in classical morning bhajans.', 0],
  ['raag-bibhas', 'Bibhas', 'બિભાસ', 'बिभास', 'Bhairav', 'Audav-Audav', 'Dha (d)', 'Re (r)', 'S r G P d S\'', 'S\' d P G r S', 'd P G P G r S', '06:00 - 09:00', 'prahar-1', 'Pratham Prahar (Day)', 'Peaceful & Uplifting', 'Classical', 'sunrise', '#F59E0B', 'Pentatonic sunrise raag radiating warmth and morning calm.', 0],
  ['raag-jogiya', 'Jogiya', 'જોગીયા', 'जोगिया', 'Bhairav', 'Audav-Shadav', 'Ma (M)', 'Sa (S)', 'S r M P d S\'', 'S\' N d P M G r S', 'S r M P d, M d P M G r S', '06:00 - 09:00', 'prahar-1', 'Pratham Prahar (Day)', 'Tender & Surrender', 'Devotional', 'sunrise', '#EA580C', 'Poignant morning raag deeply suited to bhakti and ascetic poetry.', 0],
  ['raag-gunakali', 'Gunakali', 'ગુણકલી', 'गुणकली', 'Bhairav', 'Audav-Audav', 'Dha (d)', 'Re (r)', 'S r M P d S\'', 'S\' d P M r S', 'S r M P d P M r S', '06:00 - 09:00', 'prahar-1', 'Pratham Prahar (Day)', 'Calm & Contemplative', 'Classical', 'sunrise', '#D97706', 'Pentatonic morning raag omitting Gandhar and Nishad.', 0],
  ['raag-prabhati', 'Prabhati', 'પ્રભાતી', 'प्रभाती', 'Bhairav', 'Shadav-Sampurna', 'Dha (d)', 'Re (r)', 'S r G M P d S\'', 'S\' N d P M G r S', 'r G P d P M G r S', '06:00 - 09:00', 'prahar-1', 'Pratham Prahar (Day)', 'Devotional', 'Devotional', 'sunrise', '#F59E0B', 'Signature dawn bhajan raag for Narsinh Mehta Prabhatiya.', 1],
  ['raag-kalingada', 'Kalingada', 'કલિંગડા', 'कलिंगड़ा', 'Bhairav', 'Sampurna-Sampurna', 'Pa (P)', 'Sa (S)', 'S r G M P d N S\'', 'S\' N d P M G r S', 'G M P d P M G r S', '06:00 - 09:00', 'prahar-1', 'Pratham Prahar (Day)', 'Lively Morning', 'Classical', 'sunrise', '#EAB308', 'Lively morning thumri-oriented Bhairav variant.', 0],
  ['raag-deshkar', 'Deshkar', 'દેશકાર', 'देशकार', 'Bilawal', 'Audav-Audav', 'Dha (D)', 'Ga (G)', 'S R G P D S\'', 'S\' D P G R S', 'D P G P D S\'', '06:00 - 09:00', 'prahar-1', 'Pratham Prahar (Day)', 'Joyful & Morning', 'Classical', 'sunrise', '#EAB308', 'Pentatonic morning counterpart to Bhopali emphasizing Dhaivat.', 0],
  ['raag-nat-bhairav', 'Nat Bhairav', 'નટ ભૈરવ', 'नट भैरव', 'Bhairav', 'Sampurna-Sampurna', 'Ma (M)', 'Sa (S)', 'S R G M P d N S\'', 'S\' N d P M G R S', 'S R G M d P, M G R S', '06:00 - 09:00', 'prahar-1', 'Pratham Prahar (Day)', 'Noble & Devotional', 'Classical', 'sunrise', '#F59E0B', 'Combines Shuddha Rishabh of Nat with Komal Dhaivat of Bhairav.', 0],
  ['raag-baul', 'Bairagi Bhairav', 'બૈરાગી ભૈરવ', 'बैरागी भैरव', 'Bhairav', 'Audav-Audav', 'Ma (M)', 'Sa (S)', 'S r M P n S\'', 'S\' n P M r S', 'M r S, r M P n P M r S', '06:00 - 09:00', 'prahar-1', 'Pratham Prahar (Day)', 'Meditative & Renunciation', 'Devotional', 'sunrise', '#B45309', 'Ascetic morning raag popular in Nirgun Santvani.', 0],

  // ================= PRAHAR 2 (09:00 - 12:00) Morning =================
  ['raag-jaunpuri', 'Jaunpuri', 'જૌનપુરી', 'जौनपुरी', 'Asavari', 'Shadav-Sampurna', 'Dha (d)', 'Ga (g)', 'S R M P d n S\'', 'S\' n d P M g R S', 'R M P d P, n d P, M g R S', '09:00 - 12:00', 'prahar-2', 'Dwitiya Prahar (Day)', 'Devotional & Contemplative', 'Classical', 'sunny', '#F59E0B', 'Popular late-morning raag suited for classical bandish and traditional bhajans.', 0],
  ['raag-todi', 'Miyan Ki Todi', 'મિયાં કી તોડી', 'मियाँ की तोड़ी', 'Todi', 'Sampurna-Sampurna', 'Dha (d)', 'Ga (g)', 'S r g M# P d N S\'', 'S\' N d P M# g r S', 'S r g r S, d N S r g M# d P', '09:00 - 12:00', 'prahar-2', 'Dwitiya Prahar (Day)', 'Pathos & Deep Focus', 'Classical', 'sunny', '#EA580C', 'Sovereign morning raag with intensely expressive komal swaras.', 1],
  ['raag-asavari', 'Asavari', 'આશાવરી', 'आसावरी', 'Asavari', 'Audav-Sampurna', 'Dha (d)', 'Ga (g)', 'S R M P d S\'', 'S\' n d P M g R S', 'R M P d, M P d n d P M g R S', '09:00 - 12:00', 'prahar-2', 'Dwitiya Prahar (Day)', 'Devotional & Steady', 'Classical', 'sunny', '#D97706', 'Parent raag of Asavari Thaat with dignified late-morning flow.', 0],
  ['raag-bilaskhani-todi', 'Bilaskhani Todi', 'બિલાસખાની તોડી', 'बिलासखानी तोड़ी', 'Bhairavi', 'Sampurna-Sampurna', 'Dha (d)', 'Ga (g)', 'S r g P d S\'', 'S\' n d P M g r S', 'S r g r S, d n S r g M g r S', '09:00 - 12:00', 'prahar-2', 'Dwitiya Prahar (Day)', 'Deep & Soulful', 'Classical', 'sunny', '#B45309', 'Poignant Todi created by Bilas Khan using Bhairavi scale.', 0],
  ['raag-komal-rishabh-asavari', 'Komal Rishabh Asavari', 'કોમળ ઋષભ આશાવરી', 'कोमल ऋषभ आसावरी', 'Bhairavi', 'Audav-Sampurna', 'Dha (d)', 'Ga (g)', 'S r M P d S\'', 'S\' n d P M g r S', 'r M P d, n d P, M g r S', '09:00 - 12:00', 'prahar-2', 'Dwitiya Prahar (Day)', 'Devotional', 'Classical', 'sunny', '#F59E0B', 'Ancient form of Asavari using Komal Rishabh.', 0],
  ['raag-devgandhar', 'Devgandhar', 'દેવગંધાર', 'देवगंधार', 'Asavari', 'Audav-Sampurna', 'Dha (d)', 'Ga (g)', 'S R M P d S\'', 'S\' n d P M G R S, M g R S', 'M P d P, G M g R S', '09:00 - 12:00', 'prahar-2', 'Dwitiya Prahar (Day)', 'Graceful Morning', 'Classical', 'sunny', '#EAB308', 'Features dual Gandhars in late-morning bandishes.', 0],
  ['raag-bhairav-bahar', 'Bhairav Bahar', 'ભૈરવ બહાર', 'भैरव बहार', 'Bhairav', 'Sampurna-Sampurna', 'Ma (M)', 'Sa (S)', 'S r G M P D N S\'', 'S\' n P M g M R S', 'G M P n D N S\', M P g M r S', '09:00 - 12:00', 'prahar-2', 'Dwitiya Prahar (Day)', 'Joyful Seasonal', 'Classical', 'sunny', '#EAB308', 'Springtime morning blend of Bhairav and Bahar.', 0],
  ['raag-gurjari-todi', 'Gurjari Todi', 'ગુર્જરી તોડી', 'गुर्जरी तोड़ी', 'Todi', 'Shadav-Shadav', 'Dha (d)', 'Re (r)', 'S r g M# d N S\'', 'S\' N d M# g r S', 'd M# g r, g M# d N S\'', '09:00 - 12:00', 'prahar-2', 'Dwitiya Prahar (Day)', 'Devotional & Traditional', 'Devotional', 'sunny', '#D97706', 'Historic Pancham-less Todi with deep Gujarati musical heritage.', 1],
  ['raag-deshi', 'Deshi', 'દેશી', 'देशी', 'Asavari', 'Sampurna-Sampurna', 'Pa (P)', 'Re (R)', 'S R M P n S\'', 'S\' P d M P R g R S', 'R M P d M P R g S', '09:00 - 12:00', 'prahar-2', 'Dwitiya Prahar (Day)', 'Earthy & Folk-Classical', 'Classical', 'sunny', '#EA580C', 'Expressive late-morning raag with crisp R g S turns.', 0],
  ['raag-devgiri-bilawal', 'Devgiri Bilawal', 'દેવગિરી બિલાવલ', 'देवगिरी बिलावल', 'Bilawal', 'Sampurna-Sampurna', 'Sa (S)', 'Pa (P)', 'S R G P D N S\'', 'S\' N D P M G R S', 'G R G P D N S\', D P G M G R S', '09:00 - 12:00', 'prahar-2', 'Dwitiya Prahar (Day)', 'Bright & Auspicious', 'Classical', 'sunny', '#EAB308', 'Subtle morning Bilawal blending Kalyan inflections.', 0],
  ['raag-kafi-kanada', 'Suha Kanada', 'સુહા કાનડા', 'सुहा कानड़ा', 'Kafi', 'Audav-Shadav', 'Ma (M)', 'Sa (S)', 'S R M P n S\'', 'S\' n P M g M R S', 'n P M g M R S', '09:00 - 12:00', 'prahar-2', 'Dwitiya Prahar (Day)', 'Lyrical Morning', 'Classical', 'sunny', '#F59E0B', 'Morning Kanada variety performed before noon.', 0],

  // ================= PRAHAR 3 (12:00 - 15:00) Afternoon =================
  ['raag-bhimpalasi', 'Bhimpalasi', 'ભીમપલાસી', 'भीमपलासी', 'Kafi', 'Audav-Sampurna', 'Ma (M)', 'Sa (S)', 'n S g M P n S\'', 'S\' n D P M g R S', 'n S g M P, g M g R S', '12:00 - 15:00', 'prahar-3', 'Tritiya Prahar (Day)', 'Tender & Devotional', 'Classical', 'partly-sunny', '#EA580C', 'Expressive afternoon raag deeply loved in Santvani and classical bhajans.', 1],
  ['raag-brindavani-sarang', 'Brindavani Sarang', 'વૃંદાવની સારંગ', 'वृन्दावनी सारंग', 'Kafi', 'Audav-Audav', 'Re (R)', 'Pa (P)', 'S R M P N S\'', 'S\' n P M R S', 'N S R M P, n P M R S', '12:00 - 15:00', 'prahar-3', 'Tritiya Prahar (Day)', 'Devotional & Krishna Lila', 'Devotional', 'partly-sunny', '#F59E0B', 'Midday Krishna-bhakti raag named after Vrindavan.', 1],
  ['raag-shuddha-sarang', 'Shuddha Sarang', 'શુદ્ધ સારંગ', 'शुद्ध सारंग', 'Kalyan', 'Audav-Shadav', 'Re (R)', 'Pa (P)', 'S R M# P N S\'', 'S\' N D P M# P M R S', 'N S R M# P, M R S', '12:00 - 15:00', 'prahar-3', 'Tritiya Prahar (Day)', 'Bright Afternoon', 'Classical', 'partly-sunny', '#EA580C', 'Midday Sarang utilizing both Madhyams brilliantly.', 0],
  ['raag-madhmad-sarang', 'Madhmad Sarang', 'મધમાદ સારંગ', 'मधमाद सारंग', 'Kafi', 'Audav-Audav', 'Re (R)', 'Pa (P)', 'S R M P n S\'', 'S\' n P M R S', 'n S R M P n P M R S', '12:00 - 15:00', 'prahar-3', 'Tritiya Prahar (Day)', 'Restful & Folk', 'Devotional', 'partly-sunny', '#D97706', 'Afternoon Sarang using Komal Nishad throughout.', 0],
  ['raag-gaud-sarang', 'Gaud Sarang', 'ગૌડ સારંગ', 'गौड सारंग', 'Kalyan', 'Sampurna-Sampurna', 'Ga (G)', 'Dha (D)', 'S G R M G P M# D P N D S\'', 'S\' D N P D M# P G M R S', 'S G R M G P R S', '12:00 - 15:00', 'prahar-3', 'Tritiya Prahar (Day)', 'Graceful Afternoon', 'Classical', 'partly-sunny', '#EA580C', 'Zigzagging afternoon Kalyan-Sarang favorite.', 0],
  ['raag-patdeep', 'Patdeep', 'પટદીપ', 'पटदीप', 'Kafi', 'Audav-Sampurna', 'Pa (P)', 'Sa (S)', 'N S g M P N S\'', 'S\' N D P M g R S', 'N S g M P, D P M g R S', '12:00 - 15:00', 'prahar-3', 'Tritiya Prahar (Day)', 'Deep & Soulful', 'Classical', 'partly-sunny', '#B45309', 'Romantic yet contemplative afternoon blend of Bhimpalasi with Shuddha Ni.', 1],
  ['raag-dhani', 'Dhani', 'ધાની', 'धानी', 'Kafi', 'Audav-Audav', 'Ga (g)', 'Ni (n)', 'n S g M P n S\'', 'S\' n P M g S', 'g M P n P g M g S', '12:00 - 15:00', 'prahar-3', 'Tritiya Prahar (Day)', 'Light & Melodic', 'Devotional', 'partly-sunny', '#F59E0B', 'Pentatonic afternoon/evening raag ideal for light bhajans.', 0],
  ['raag-pilu', 'Pilu', 'પીલુ', 'पीलू', 'Kafi', 'Sampurna-Sampurna', 'Ga (g)', 'Ni (N)', 'N S g M P D P N S\'', 'S\' n D P M g R S N S', 'g M P N S\', n D P, M g R S', '12:00 - 15:00 / All Times', 'prahar-3', 'Tritiya Prahar (Day)', 'Expressive & Thumri', 'Devotional', 'partly-sunny', '#D97706', 'Beloved semi-classical raag rich in Lokgeet and Bhakti thumris.', 1],
  ['raag-miyan-ki-sarang', 'Miyan Ki Sarang', 'મિયાં કી સારંગ', 'मियाँ की सारंग', 'Kafi', 'Audav-Shadav', 'Re (R)', 'Pa (P)', 'S R M P n D N S\'', 'S\' n P M R S', 'S R M P D n P M R S', '12:00 - 15:00', 'prahar-3', 'Tritiya Prahar (Day)', 'Deep Afternoon', 'Classical', 'partly-sunny', '#EA580C', 'Tansen creation combining Sarang with Kanada-like Dha-Ni.', 0],
  ['raag-hamsakinkini', 'Hamsakinkini', 'હંસકિંકિણી', 'हंसकिंकिणी', 'Kafi', 'Audav-Sampurna', 'Pa (P)', 'Sa (S)', 'S G M P N S\'', 'S\' n D P M g R S', 'G M P N S\', n D P M g R S', '12:00 - 15:00', 'prahar-3', 'Tritiya Prahar (Day)', 'Graceful', 'Classical', 'partly-sunny', '#F59E0B', 'Afternoon raag showcasing subtle switch from Shuddha Ga to Komal Ga.', 0],
  ['raag-megh-afternoon', 'Megh', 'મેઘ', 'मेघ', 'Kafi', 'Audav-Audav', 'Ma (M)', 'Sa (S)', 'S R M P n S\'', 'S\' n P M R S', 'M R S, n P M R S', '12:00 - 15:00 / Monsoon', 'prahar-3', 'Tritiya Prahar (Day)', 'Rain & Majestic', 'Classical', 'partly-sunny', '#0284C7', 'Deep monsoon afternoon raag with grave Gamaks.', 0],

  // ================= PRAHAR 4 (15:00 - 18:00) Dusk / Pre-Evening =================
  ['raag-multani', 'Multani', 'મુલતાની', 'मुलतानी', 'Todi', 'Audav-Sampurna', 'Pa (P)', 'Sa (S)', 'N S g M# P N S\'', 'S\' N d P M# g r S', 'N S M# g M# P, g r S', '15:00 - 18:00', 'prahar-4', 'Chaturtha Prahar (Day)', 'Introspective', 'Classical', 'sunset', '#D97706', 'Late afternoon sandhiprakash raag with rich resonance.', 0],
  ['raag-marwa', 'Marwa', 'મારવા', 'मारवा', 'Marwa', 'Shadav-Shadav', 'Re (r)', 'Dha (D)', 'N r G M# D N S\'', 'S\' N D M# G r S', 'D M# G r, G M# D N r S', '15:00 - 18:00', 'prahar-4', 'Chaturtha Prahar (Day)', 'Serene Dusk', 'Classical', 'sunset', '#B45309', 'Sunset raag omitting Pa and emphasizing Komal Rishabh.', 0],
  ['raag-poorvi', 'Poorvi', 'પૂર્વી', 'पूर्वी', 'Poorvi', 'Sampurna-Sampurna', 'Ga (G)', 'Ni (N)', 'N r G M# P d N S\'', 'S\' N d P M# G M r S', 'N r G M# d P, M# G M r G r S', '15:00 - 18:00', 'prahar-4', 'Chaturtha Prahar (Day)', 'Twilight Contemplation', 'Classical', 'sunset', '#D97706', 'Parent of Poorvi Thaat using both Madhyams at sunset.', 0],
  ['raag-puriya-dhanashree', 'Puriya Dhanashree', 'પૂરિયા ધનાશ્રી', 'पूरिया धनाश्री', 'Poorvi', 'Sampurna-Sampurna', 'Pa (P)', 'Sa (S)', 'N r G M# P d N S\'', 'S\' N d P M# G M# r G r S', 'N r G M# P, d P M# G r G r S', '15:00 - 18:00', 'prahar-4', 'Chaturtha Prahar (Day)', 'Deep Evening Prayer', 'Devotional', 'sunset', '#EA580C', 'Widely performed sunset devotional & classical concert favorite.', 1],
  ['raag-shree', 'Shree', 'શ્રી', 'श्री', 'Poorvi', 'Audav-Sampurna', 'Re (r)', 'Pa (P)', 'S r M# P N S\'', 'S\' N d P M# G r S', 'r r P, M# G r, r P M# r S', '15:00 - 18:00', 'prahar-4', 'Chaturtha Prahar (Day)', 'Majestic Twilight', 'Classical', 'sunset', '#7C2D12', 'Majestic dusk raag anchored by dramatic r-P leaps.', 0],
  ['raag-puriya', 'Puriya', 'પૂરિયા', 'पूरिया', 'Marwa', 'Shadav-Shadav', 'Ga (G)', 'Ni (N)', 'N r G M# D N S\'', 'S\' N D M# G r S', 'N r G, M# G r S, M# D N D M# G', '15:00 - 18:00', 'prahar-4', 'Chaturtha Prahar (Day)', 'Peaceful Sunset', 'Classical', 'sunset', '#D97706', 'Soulful evening twilight raag centering on Ga and Ni.', 0],
  ['raag-madhuvanti', 'Madhuvanti', 'મધુવંતી', 'मधुवंती', 'Todi', 'Audav-Sampurna', 'Pa (P)', 'Sa (S)', 'N S g M# P N S\'', 'S\' N D P M# g R S', 'N S g M# P, M# g R S', '15:00 - 18:00', 'prahar-4', 'Chaturtha Prahar (Day)', 'Sweet & Expressive', 'Devotional', 'sunset', '#7C3AED', 'Beloved romantic-devotional dusk raag.', 1],
  ['raag-puria-kalyan', 'Puriya Kalyan', 'પૂરિયા કલ્યાણ', 'पूरिया कल्याण', 'Marwa', 'Shadav-Sampurna', 'Ga (G)', 'Dha (D)', 'N r G M# P D N S\'', 'S\' N D P M# G r S', 'N r G M# D N S\', P M# G r S', '15:00 - 18:00', 'prahar-4', 'Chaturtha Prahar (Day)', 'Serene & Spiritual', 'Classical', 'sunset', '#B45309', 'Fusion of Puriya lower tetrachord and Kalyan upper.', 0],
  ['raag-basant-mukh', 'Gauri (Poorvi)', 'ગૌરી', 'गौरी', 'Poorvi', 'Audav-Sampurna', 'Re (r)', 'Pa (P)', 'S r M# P N S\'', 'S\' N d P M# G r S', 'r G M# P d P M# G r S', '15:00 - 18:00', 'prahar-4', 'Chaturtha Prahar (Day)', 'Meditative Dusk', 'Classical', 'sunset', '#9A3412', 'Rare twilight raag of devotional Sikh Gurbani and classical repertoire.', 0],
  ['raag-charukeshi', 'Charukeshi', 'ચારુકેશી', 'चारुकेशी', 'Bhairavi', 'Sampurna-Sampurna', 'Ma (M)', 'Sa (S)', 'S R G M P d n S\'', 'S\' n d P M G R S', 'G M P d n d P M G R S', '15:00 - 18:00 / Late Afternoon', 'prahar-4', 'Chaturtha Prahar (Day)', 'Devotional & Emotional', 'Devotional', 'sunset', '#EA580C', 'Melodic Carnatic-origin raag popular in bhajans and ghazals.', 1],
  ['raag-barwa', 'Barwa', 'બરવા', 'बरवा', 'Kafi', 'Sampurna-Sampurna', 'Re (R)', 'Pa (P)', 'S R M P D n S\'', 'S\' N D P M g R S', 'R M P D P, M g R S', '15:00 - 18:00', 'prahar-4', 'Chaturtha Prahar (Day)', 'Warm Dusk', 'Classical', 'sunset', '#D97706', 'Gentle late afternoon raag.', 0],

  // ================= PRAHAR 5 (18:00 - 21:00) Evening =================
  ['raag-yaman', 'Yaman (Kalyan)', 'યમન', 'यमन', 'Kalyan', 'Sampurna-Sampurna', 'Ga (G)', 'Ni (N)', 'N R G M# D N S\'', 'S\' N D P M# G R S', 'N R G M# P, M# G R S', '18:00 - 21:00', 'prahar-5', 'Pratham Prahar (Night)', 'Peaceful & Auspicious', 'Devotional', 'moon', '#4338CA', 'Most beloved evening raag for Aarti, Bhajan Sandhya, and Riyaz.', 1],
  ['raag-bhopali', 'Bhopali', 'ભૂપાલી', 'भूपाली', 'Kalyan', 'Audav-Audav', 'Ga (G)', 'Dha (D)', 'S R G P D S\'', 'S\' D P G R S', 'G R S D S R G, P G D P G R S', '18:00 - 21:00', 'prahar-5', 'Pratham Prahar (Night)', 'Joyful & Pure', 'Devotional', 'moon', '#6366F1', 'Pentatonic evening raag widely used in Bhajans, Garba, and beginner Riyaz.', 1],
  ['raag-shuddh-kalyan', 'Shuddh Kalyan', 'શુદ્ધ કલ્યાણ', 'शुद्ध कल्याण', 'Kalyan', 'Audav-Sampurna', 'Ga (G)', 'Dha (D)', 'S R G P D S\'', 'S\' N D P M# G R S', 'G R S, D S R G P, M# G R S', '18:00 - 21:00', 'prahar-5', 'Pratham Prahar (Night)', 'Dignified & Devotional', 'Classical', 'moon', '#4338CA', 'Combines Bhopali ascent with Yaman-textured descent.', 0],
  ['raag-kedar', 'Kedar', 'કેદાર', 'केदार', 'Kalyan', 'Audav-Shadav', 'Ma (M)', 'Sa (S)', 'S M, M P, D P, N D S\'', 'S\' N D P M# P D P M R S', 'S M, M P, M# P D P M, R S', '18:00 - 21:00', 'prahar-5', 'Pratham Prahar (Night)', 'Heroic & Devotional', 'Devotional', 'moon', '#312E81', 'Major evening concert & temple bhajan raag centering around Madhyam.', 1],
  ['raag-hamsadhwani', 'Hamsadhwani', 'હંસધ્વનિ', 'हंसध्वनि', 'Bilawal', 'Audav-Audav', 'Sa (S)', 'Pa (P)', 'S R G P N S\'', 'S\' N P G R S', 'G P N S\', N P G R S', '18:00 - 21:00', 'prahar-5', 'Pratham Prahar (Night)', 'Auspicious & Energetic', 'Devotional', 'moon', '#4F46E5', 'Bright pentatonic opening raag ("Lagi Lagan" / Ganesh Vandana).', 1],
  ['raag-kamod', 'Kamod', 'કામોદ', 'कामोद', 'Kalyan', 'Shadav-Sampurna', 'Pa (P)', 'Re (R)', 'S R P M# P D P N D S\'', 'S\' N D P M# P G M P G M R S', 'R P, M# P D P, G M P G M R S', '18:00 - 21:00', 'prahar-5', 'Pratham Prahar (Night)', 'Graceful Evening', 'Classical', 'moon', '#4338CA', 'Classic Kalyan family raag full of signature vakra meends.', 0],
  ['raag-chhayanat', 'Chhayanat', 'છાયાનટ', 'छायानट', 'Kalyan', 'Sampurna-Sampurna', 'Pa (P)', 'Re (R)', 'S R G M P D N S\'', 'S\' N D P M# P G M R S', 'R G M P, D P M R S', '18:00 - 21:00', 'prahar-5', 'Pratham Prahar (Night)', 'Romantic & Joyful', 'Classical', 'moon', '#6366F1', 'Rich evening concert raag connecting Kalyan and Bilawal.', 0],
  ['raag-shyam-kalyan', 'Shyam Kalyan', 'શ્યામ કલ્યાણ', 'श्याम कल्याण', 'Kalyan', 'Audav-Sampurna', 'Sa (S)', 'Pa (P)', 'S R M# P N S\'', 'S\' N D P M# P G M R S', 'R M# P N S\', D P G M R S', '18:00 - 21:00', 'prahar-5', 'Pratham Prahar (Night)', 'Serene & Devotional', 'Classical', 'moon', '#4338CA', 'Blend of Kamod and Yaman frequently paired with evening bhajans.', 0],
  ['raag-bihag', 'Bihag', 'બિહાગ', 'बिहाग', 'Bilawal', 'Audav-Sampurna', 'Ga (G)', 'Ni (N)', 'N S G M P N S\'', 'S\' N D P M# G M G R S', 'N S G M P, G M G R S', '18:00 - 21:00 / Early Night', 'prahar-5', 'Pratham Prahar (Night)', 'Joyful & Expressive', 'Devotional', 'moon', '#4F46E5', 'Bright evening raag beloved across Gujarati bhajans and ghazals.', 1],
  ['raag-durga', 'Durga', 'દુર્ગા', 'दुर्गा', 'Bilawal', 'Audav-Audav', 'Ma (M)', 'Sa (S)', 'S R M P D S\'', 'S\' D P M R S', 'D S R M P D M R S', '18:00 - 21:00', 'prahar-5', 'Pratham Prahar (Night)', 'Pure & Devotional', 'Devotional', 'moon', '#6366F1', 'Pure 5-note evening raag ideal for Garba, Devi Stuti, and Bhajans.', 1],
  ['raag-tilak-kamod', 'Tilak Kamod', 'તિલક કામોદ', 'तिलक कामोद', 'Khamaj', 'Shadav-Sampurna', 'Re (R)', 'Pa (P)', 'P N S R G S, R M P D M P S\'', 'S\' P D M G, S R G S N P', 'P N S R G S, R M P D P', '18:00 - 21:00', 'prahar-5', 'Pratham Prahar (Night)', 'Playful & Joyful', 'Devotional', 'moon', '#4338CA', 'Lilting rhythmic evening raag widely heard in Ras-Garba and Bhajans.', 0],
  ['raag-shankara', 'Shankara', 'શંકરા', 'शंकरा', 'Bilawal', 'Audav-Shadav', 'Ga (G)', 'Ni (N)', 'S G P N D S\'', 'S\' N D P G P R S', 'G P N D S\', N P G P R S', '18:00 - 21:00 / Night', 'prahar-5', 'Pratham Prahar (Night)', 'Majestic Shiva Bhakti', 'Devotional', 'moon', '#312E81', 'Noble Shiv-Bhakti evening raag of strong rhythmic character.', 0],

  // ================= PRAHAR 6 (21:00 - 00:00) Night =================
  ['raag-desh', 'Desh', 'દેશ', 'देश', 'Khamaj', 'Audav-Sampurna', 'Re (R)', 'Pa (P)', 'S R M P N S\'', 'S\' n D P M G R G N S', 'R M P N S\', n D P, M G R', '21:00 - 00:00', 'prahar-6', 'Dwitiya Prahar (Night)', 'Romantic & Patriotic', 'Devotional', 'moon', '#0F766E', 'Very popular night raag for Lokgeet, Santvani, and devotional songs.', 1],
  ['raag-bageshri', 'Bageshri', 'બાગેશ્રી', 'बागेश्री', 'Kafi', 'Audav-Audav/Sampurna', 'Ma (M)', 'Sa (S)', 'n S g M D n S\'', 'S\' n D M P D g M g R S', 'D n S M, g M D n D M, g R S', '21:00 - 00:00', 'prahar-6', 'Dwitiya Prahar (Night)', 'Longing & Devotion', 'Classical', 'moon', '#312E81', 'Graceful night raag with emphasis on Madhyam and Dhaivat.', 1],
  ['raag-khamaj', 'Khamaj', 'ખમાજ', 'खमाज', 'Khamaj', 'Shadav-Sampurna', 'Ga (G)', 'Ni (N)', 'S G M P D N S\'', 'S\' n D P M G R S', 'G M P D n D P, G M G R S', '21:00 - 00:00', 'prahar-6', 'Dwitiya Prahar (Night)', 'Joyful & Expressive', 'Devotional', 'moon', '#0F766E', 'Parent raag of Khamaj Thaat featured in Vaishnav Jan, Ras, and Thumri.', 1],
  ['raag-rageshri', 'Rageshri', 'રાગેશ્રી', 'रागेश्री', 'Khamaj', 'Audav-Shadav', 'Ga (G)', 'Ni (N)', 'S G M D N S\'', 'S\' n D M G R S', 'G M D n D M, G M R S', '21:00 - 00:00', 'prahar-6', 'Dwitiya Prahar (Night)', 'Graceful Night', 'Classical', 'moon', '#312E81', 'Pancham-less night raag close to Bageshri using Shuddha Gandhar.', 0],
  ['raag-jog', 'Jog', 'જોગ', 'जोग', 'Kafi', 'Audav-Audav', 'Ma (M)', 'Sa (S)', 'S G M P n S\'', 'S\' n P M g S', 'G M P n P M, g M g S', '21:00 - 00:00', 'prahar-6', 'Dwitiya Prahar (Night)', 'Passionate & Energetic', 'Devotional', 'moon', '#4338CA', 'Dynamic 5-note night raag showcasing dual Gandhars cleanly.', 1],
  ['raag-jaijaivanti', 'Jaijaivanti', 'જયજયવંતી', 'जयजयवंती', 'Khamaj', 'Sampurna-Sampurna', 'Re (R)', 'Pa (P)', 'S R g R S D n R G M P N S\'', 'S\' n D P M G R g R S', 'D n R, G M P, n D P, M G R g R S', '21:00 - 00:00', 'prahar-6', 'Dwitiya Prahar (Night)', 'Majestic & Grand', 'Classical', 'moon', '#1E1B4B', 'Rich midnight-threshold concert raag with poignant R g R S.', 0],
  ['raag-kirwani', 'Kirwani', 'કિરવાણી', 'किरवाणी', 'Asavari', 'Sampurna-Sampurna', 'Pa (P)', 'Sa (S)', 'S R g M P d N S\'', 'S\' N d P M g R S', 'g M P d N S\', d P M g R S', '21:00 - 00:00', 'prahar-6', 'Dwitiya Prahar (Night)', 'Soulful & Melodic', 'Devotional', 'moon', '#312E81', 'Harmonious night raag loved for bhajans, ghazals, and instrumentals.', 1],
  ['raag-tilang', 'Tilang', 'તિલંગ', 'तिलंग', 'Khamaj', 'Audav-Audav', 'Ga (G)', 'Ni (N)', 'S G M P N S\'', 'S\' n P M G S', 'N S G M P, n P M G S', '21:00 - 00:00', 'prahar-6', 'Dwitiya Prahar (Night)', 'Devotional & Playful', 'Devotional', 'moon', '#0F766E', '5-note melodic night raag widely used in Garba and Bhajans.', 0],
  ['raag-kalavati', 'Kalavati', 'કલાવતી', 'कलावती', 'Khamaj', 'Audav-Audav', 'Pa (P)', 'Sa (S)', 'S G P D n S\'', 'S\' n D P G S', 'G P D n D P G S', '21:00 - 00:00', 'prahar-6', 'Dwitiya Prahar (Night)', 'Peaceful & Sweet', 'Devotional', 'moon', '#4338CA', 'Pentatonic night raag famous in light bhajans and devotional songs.', 0],
  ['raag-pahadi', 'Pahadi', 'પહાડી', 'पहाड़ी', 'Bilawal', 'Audav-Audav', 'Sa (S)', 'Pa (P)', 'S R G P D S\'', 'S\' D P G R S D P', 'P D S R G P D P G R S', '21:00 - 00:00 / Light', 'prahar-6', 'Dwitiya Prahar (Night)', 'Folk & Romantic', 'Devotional', 'moon', '#0F766E', 'Mountain folk melody basis for Gujarati Lokgeet and light bhajans.', 1],
  ['raag-shivranjani', 'Shivranjani', 'શિવરંજની', 'शिवरंजनी', 'Kafi', 'Audav-Audav', 'Pa (P)', 'Sa (S)', 'S R g P D S\'', 'S\' D P g R S', 'S R g P D P g R S', '21:00 - 00:00', 'prahar-6', 'Dwitiya Prahar (Night)', 'Devotional & Pathos', 'Devotional', 'moon', '#6366F1', 'Pentatonic Bhopali with Komal Ga; hugely popular in Santvani & Ghazals.', 1],
  ['raag-nand', 'Nand (Anandi)', 'નંદ', 'नंद', 'Kalyan', 'Sampurna-Sampurna', 'Sa (S)', 'Pa (P)', 'S R G M P D N P, M# D N S\'', 'S\' N D P M# P G M R S', 'S G M P, D P M# P, G M R S', '21:00 - 00:00', 'prahar-6', 'Dwitiya Prahar (Night)', 'Joyful & Regal', 'Classical', 'moon', '#312E81', 'Celebratory night raag combining Bihag, Kamod, and Kalyan colors.', 0],

  // ================= PRAHAR 7 (00:00 - 03:00) Midnight =================
  ['raag-darbari', 'Darbari Kanada', 'દરબારી કાનડા', 'दरबारी कानड़ा', 'Asavari', 'Sampurna-Sampurna', 'Re (R)', 'Pa (P)', 'S R g M P d n S\'', 'S\' d n P M P g M R S', 'R g~ R S, d n S, M P d n S\'', '00:00 - 03:00', 'prahar-7', 'Tritiya Prahar (Night)', 'Majestic & Deep', 'Classical', 'sparkles', '#1E1B4B', 'Majestic late-night raag with slow andolan on Komal Gandhar.', 1],
  ['raag-malkauns', 'Malkauns', 'માલકૌંસ', 'मालकौंस', 'Bhairavi', 'Audav-Audav', 'Ma (M)', 'Sa (S)', 'S g M d n S\'', 'S\' n d M g S', 'g M d n d M, g M g S', '00:00 - 03:00', 'prahar-7', 'Tritiya Prahar (Night)', 'Meditative & Energetic', 'Devotional', 'sparkles', '#7C3AED', 'Deep pentatonic midnight raag often used in meditative Santvani.', 1],
  ['raag-chandrakauns', 'Chandrakauns', 'ચંદ્રકૌંસ', 'चन्द्रकौंस', 'Bhairavi', 'Audav-Audav', 'Ma (M)', 'Sa (S)', 'S g M d N S\'', 'S\' N d M g S', 'g M d N S\', N d M g S', '00:00 - 03:00', 'prahar-7', 'Tritiya Prahar (Night)', 'Moonlit & Devotional', 'Devotional', 'sparkles', '#4338CA', 'Malkauns with Shuddha Ni radiating cool midnight serenity.', 0],
  ['raag-adana', 'Adana', 'અડાણા', 'अड़ाना', 'Asavari', 'Shadav-Sampurna', 'Taar Sa', 'Pa (P)', 'S R M P n P S\'', 'S\' d n P M P g M R S', 'n P M P S\', d n P, M g M R S', '00:00 - 03:00', 'prahar-7', 'Tritiya Prahar (Night)', 'Energetic Midnight', 'Classical', 'sparkles', '#312E81', 'High-octave spirited cousin of Darbari Kanada.', 0],
  ['raag-bahar', 'Bahar', 'બહાર', 'बहार', 'Kafi', 'Shadav-Shadav', 'Ma (M)', 'Sa (S)', 'N S M P g M n D N S\'', 'S\' n P M P g M R S', 'n P M P g M n D N S\'', '00:00 - 03:00 / Spring', 'prahar-7', 'Tritiya Prahar (Night)', 'Festive & Seasonal', 'Classical', 'sparkles', '#059669', 'Jubilant spring/midnight raag featuring swirling Taans.', 0],
  ['raag-kaushik-dhwani', 'Kaushik Dhwani', 'કૌશિક ધ્વનિ', 'कौशिक ध्वनि', 'Khamaj', 'Audav-Audav', 'Ma (M)', 'Sa (S)', 'S G M D N S\'', 'S\' N D M G S', 'D N S G M D N S\'', '00:00 - 03:00', 'prahar-7', 'Tritiya Prahar (Night)', 'Pure Midnight Calm', 'Classical', 'sparkles', '#1E1B4B', 'Sweet midnight pentatonic raag removing Re and Pa.', 0],
  ['raag-bhinna-shadja', 'Bhinna Shadja', 'ભિન્ન ષડ્જ', 'भिन्न षड्ज', 'Bilawal', 'Audav-Audav', 'Ma (M)', 'Sa (S)', 'S G M d N S\'', 'S\' N d M G S', 'S G M d N S\', N d M G S', '00:00 - 03:00', 'prahar-7', 'Tritiya Prahar (Night)', 'Spiritual & Serene', 'Devotional', 'sparkles', '#312E81', 'Deep midnight scale closely linked to Kaushik Dhwani.', 0],
  ['raag-shahana', 'Shahana Kanada', 'શાહાના કાનડા', 'शाहाना कानड़ा', 'Kafi', 'Shadav-Sampurna', 'Pa (P)', 'Sa (S)', 'n S R g M P D n S\'', 'S\' n D n P M g M R S', 'M P D n P M g M R S', '00:00 - 03:00', 'prahar-7', 'Tritiya Prahar (Night)', 'Regal Midnight', 'Classical', 'sparkles', '#1E1B4B', 'Kanada variety combining Bageshri and Bahar shades.', 0],
  ['raag-nayaki-kanada', 'Nayaki Kanada', 'નાયકી કાનડા', 'नायकी कानड़ा', 'Kafi', 'Shadav-Shadav', 'Ma (M)', 'Sa (S)', 'S R g M P n S\'', 'S\' n P M P g M R S', 'P M g M R S, n P S', '00:00 - 03:00', 'prahar-7', 'Tritiya Prahar (Night)', 'Grave & Classic', 'Classical', 'sparkles', '#4338CA', 'Dhaivat-less Kanada sung during deep midnight hours.', 0],
  ['raag-miyan-malhar', 'Miyan Malhar', 'મિયાં મલ્હાર', 'मियाँ मल्हार', 'Kafi', 'Sampurna-Sampurna', 'Ma (M)', 'Sa (S)', 'S R P M P n D N S\'', 'S\' n P M P g M R S', 'M R P, g M R S, D N S\'', '00:00 - 03:00 / Monsoon', 'prahar-7', 'Tritiya Prahar (Night)', 'Thunderous Monsoon', 'Classical', 'sparkles', '#0284C7', 'Majestic monsoon midnight raag attributed to Miyan Tansen.', 0],
  ['raag-jogkauns', 'Jogkauns', 'જોગકૌંસ', 'जोगकौंस', 'Bhairavi', 'Audav-Shadav', 'Ma (M)', 'Sa (S)', 'S G M d N S\'', 'S\' N d P M g S', 'G M d N S\', d P M g S', '00:00 - 03:00', 'prahar-7', 'Tritiya Prahar (Night)', 'Deep Santvani', 'Devotional', 'sparkles', '#7C3AED', 'Soulful modern midnight blend of Jog and Chandrakauns.', 0],

  // ================= PRAHAR 8 (03:00 - 06:00) Pre-Dawn / Brahma Muhurat =================
  ['raag-bhairavi', 'Bhairavi', 'ભૈરવી', 'भैरवी', 'Bhairavi', 'Sampurna-Sampurna', 'Ma (M)', 'Sa (S)', 'S r g M P d n S\'', 'S\' n d P M g r S', 'g M d P, g M r S', '03:00 - 06:00 / Concluding', 'prahar-8', 'Chaturtha Prahar (Night)', 'Devotional & Surrender', 'Devotional', 'star', '#0F766E', 'Concluding raag of Santvani & classical concerts; deeply emotional.', 1],
  ['raag-lalit', 'Lalit', 'લલિત', 'ललित', 'Marwa', 'Shadav-Shadav', 'Ma (M)', 'Sa (S)', 'N r G M M# M G M# d N S\'', 'S\' N d M# d M# M G r S', 'N r G M M# M G r S', '03:00 - 06:00', 'prahar-8', 'Chaturtha Prahar (Night)', 'Pre-Dawn Meditation', 'Devotional', 'star', '#0F766E', 'Sacred Brahma Muhurat raag famous for dual Madhyams.', 1],
  ['raag-sohani', 'Sohani', 'સોહની', 'सोहनी', 'Marwa', 'Audav-Shadav', 'Dha (D)', 'Ga (G)', 'S G M# D N S\'', 'S\' N D M# G r S', 'M# D N S\' r\' S\', N D M# G', '03:00 - 06:00', 'prahar-8', 'Chaturtha Prahar (Night)', 'Radiant Pre-Dawn', 'Classical', 'star', '#4338CA', 'High-register pre-dawn raag celebrating approaching sunrise.', 0],
  ['raag-paraj', 'Paraj', 'પરજ', 'परज', 'Poorvi', 'Shadav-Sampurna', 'Sa (S)', 'Pa (P)', 'N S G M# d N S\'', 'S\' N d P M# P G M# G r S', 'M# d N S\', d P M# G M r S', '03:00 - 06:00', 'prahar-8', 'Chaturtha Prahar (Night)', 'Brisk Pre-Dawn', 'Classical', 'star', '#D97706', 'Sparkling pre-dawn Poorvi raag often sung right before dawn.', 0],
  ['raag-bhatiyar', 'Bhatiyar', 'ભટિયાર', 'भटियार', 'Marwa', 'Sampurna-Sampurna', 'Ma (M)', 'Sa (S)', 'S M P G M D S\'', 'S\' r\' N D P M P G r S', 'S D P M P G M r S', '03:00 - 06:00', 'prahar-8', 'Chaturtha Prahar (Night)', 'Serene Brahma Muhurat', 'Classical', 'star', '#0F766E', 'Reflective pre-dawn Marwa raag bridging night to sunrise.', 0],
  ['raag-basant', 'Basant', 'બસંત', 'बसंत', 'Poorvi', 'Audav-Sampurna', 'Taar Sa', 'Pa (P)', 'S G M# d r\' S\'', 'S\' N d P M# G M G r S', 'M# d S\', N d P M# G r S', '03:00 - 06:00 / Spring', 'prahar-8', 'Chaturtha Prahar (Night)', 'Vibrant Pre-Dawn', 'Classical', 'star', '#EAB308', 'Lively Poorvi raag celebrating spring and morning awakening.', 0],
  ['raag-hindol', 'Hindol', 'હિંડોળ', 'हिंडोल', 'Kalyan', 'Audav-Audav', 'Dha (D)', 'Ga (G)', 'S G M# D N S\'', 'S\' N D M# G S', 'G M# D M# G S', '03:00 - 06:00 / Dawn', 'prahar-8', 'Chaturtha Prahar (Night)', 'Swinging & Sacred', 'Devotional', 'star', '#F59E0B', 'Swinging pentatonic dawn raag omitting Re and Pa.', 0],
  ['raag-khat', 'Khat', 'ખટ', 'खट', 'Asavari', 'Sampurna-Sampurna', 'Dha (d)', 'Ga (g)', 'S R M P d n S\'', 'S\' n d P M g R S', 'R M P d, n d P, g M R S', '03:00 - 06:00', 'prahar-8', 'Chaturtha Prahar (Night)', 'Quiet Pre-Dawn', 'Classical', 'star', '#312E81', 'Rare six-note pre-dawn blend with traditional Asavari contours.', 0],
  ['raag-lalita-gauri', 'Lalit Pancham', 'લલિત પંચમ', 'ललित पंचम', 'Bhairav', 'Sampurna-Sampurna', 'Ma (M)', 'Sa (S)', 'S r G M M# M d N S\'', 'S\' N d P M# G r S', 'N r G M M# P d M# M G r S', '03:00 - 06:00', 'prahar-8', 'Chaturtha Prahar (Night)', 'Devotional Dawn', 'Classical', 'star', '#0F766E', 'Variant of Lalit incorporating Pancham gently in descent.', 0],
  ['raag-sindhura', 'Sindhura', 'સિંધુરા', 'सिंधुरा', 'Kafi', 'Audav-Sampurna', 'Sa (S)', 'Pa (P)', 'S R M P D S\'', 'S\' n D P M g R S', 'R M P D M P g R S', '03:00 - 06:00 / Concluding', 'prahar-8', 'Chaturtha Prahar (Night)', 'Folk & Santvani Finale', 'Devotional', 'star', '#EA580C', 'Traditional Santvani concluding & morning Hori-Dhamar favorite.', 1],
  ['raag-ramdasi-malhar', 'Jait', 'જૈત', 'जैत', 'Marwa', 'Audav-Audav', 'Pa (P)', 'Re (r)', 'S R G P D S\'', 'S\' D P G r S', 'P G r S, S R G P D S\'', '03:00 - 06:00 / Pre-Dawn', 'prahar-8', 'Chaturtha Prahar (Night)', 'Pure Pre-Dawn', 'Classical', 'star', '#B45309', 'Rare dawn pentatonic gem using subtle dual Rishabh.', 0],
];

export async function seedExtendedRaagCatalog(db: DatabaseAdapter, timestamp: string): Promise<void> {
  for (const [
    id,
    name,
    guj,
    hin,
    thaat,
    jaati,
    vadi,
    samvadi,
    aaroh,
    avaroh,
    pakad,
    time,
    pid,
    pname,
    mood,
    cat,
    icon,
    color,
    desc,
    fav,
  ] of EXTENDED_RAAG_CATALOG) {
    await db.runAsync(
      `INSERT OR IGNORE INTO raags (
        id, name, gujarati_name, hindi_name, thaat, jaati, vadi, samvadi,
        aaroh, avaroh, pakad, singing_time, prahar_id, prahar_name,
        mood_rasa, category, icon_key, color_hex, description,
        special_characteristics, riyaz_notes, is_favorite,
        created_at, updated_at, version, sync_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, ?, ?, 1, 'synced')`,
      [
        id,
        name,
        guj,
        hin,
        thaat,
        jaati,
        vadi,
        samvadi,
        aaroh,
        avaroh,
        pakad,
        time,
        pid,
        pname,
        mood,
        cat,
        icon,
        color,
        desc,
        fav,
        timestamp,
        timestamp,
      ]
    );

    await db.runAsync(
      `INSERT OR IGNORE INTO raag_prahar_mappings (id, raag_id, prahar_id, tradition, priority, notes, created_at, updated_at, version, sync_status)
       VALUES (?, ?, ?, 'Hindustani Classical', 1, '', ?, ?, 1, 'synced')`,
      [`map-${id}-${pid}`, id, pid, timestamp, timestamp]
    );
  }
}
