// Om & Sky Limited — 24/7 customer chat backend (DigitalOcean Functions, Node.js web action)
// Secrets (OPENAI_API_KEY / XAI_API_KEY / RESEND_API_KEY) are read from environment only and never sent to the browser.
'use strict';
const KB = require('./knowledge.json');

const MAX_MSG = 800;            // chars per visitor message
const MAX_TURNS = 40;           // visitor messages per conversation
const MAX_BODY = 24000;         // chars of JSON body
const RL_WINDOW_MS = 10 * 60 * 1000;
const RL_MAX = 80;              // requests per IP per window
const WA_NUMBER = '447453278554';
const PHONE = '07453 278554';
const TO_EMAIL_DEFAULT = 'omskylimited@yahoo.co.uk';

const DEFAULT_ORIGINS = [
  'https://omskybuiltright.co.uk',
  'https://www.omskybuiltright.co.uk',
  'https://omsky-demo-enxfv.ondigitalocean.app',
  'https://omsky-chat-preview-dpbkw.ondigitalocean.app',
  'http://localhost:8000',
  'http://127.0.0.1:8000'
];

// ---------- helpers ----------
const buckets = new Map();
function rateLimited(ip) {
  const now = Date.now();
  let b = buckets.get(ip);
  if (!b || now - b.start > RL_WINDOW_MS) { b = { start: now, n: 0 }; buckets.set(ip, b); }
  b.n++;
  if (buckets.size > 5000) { for (const [k, v] of buckets) if (now - v.start > RL_WINDOW_MS) buckets.delete(k); }
  return b.n > RL_MAX;
}
function allowedOrigins() {
  const extra = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
  return DEFAULT_ORIGINS.concat(extra);
}
function originOf(event) {
  const h = (event.http && event.http.headers) || {};
  return String(h.origin || '').replace(/\/$/, '');
}
function corsHeaders(origin) {
  const ok = origin && allowedOrigins().includes(origin);
  const h = {
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '600',
    'Cache-Control': 'no-store'
  };
  if (ok) h['Access-Control-Allow-Origin'] = origin;
  return { ok: !!ok, headers: h };
}
function clientIp(event) {
  const h = (event.http && event.http.headers) || {};
  const xff = String(h['x-forwarded-for'] || '').split(',')[0].trim();
  return xff || h['cf-connecting-ip'] || h['x-real-ip'] || 'unknown';
}
function clean(v, max) {
  if (v === undefined || v === null) return '';
  return String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max || 300);
}
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function resp(status, body, headers) { return { statusCode: status, body, headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}) }; }

// ---------- service area ----------
const CENTRAL_DISTRICTS = new Set(['EC1A','EC1M','EC1N','EC1R','EC1V','EC1Y','EC2A','EC2M','EC2N','EC2R','EC2V','EC2Y','EC3A','EC3M','EC3N','EC3R','EC3V','EC4A','EC4M','EC4N','EC4R','EC4V','EC4Y',
  'WC1A','WC1B','WC1E','WC1H','WC1N','WC1R','WC1V','WC1X','WC2A','WC2B','WC2E','WC2H','WC2N','WC2R','W1B','W1C','W1D','W1F','W1G','W1H','W1J','W1K','W1S','W1T','W1U','W1W',
  'SW1A','SW1E','SW1H','SW1P','SW1V','SW1W','SW1X','SW1Y','SE1','SE11','NW1','W2','WC2','EC1','EC2','EC3','EC4','WC1','W1','SW1']);
const CENTRAL_NAMES = ['central london', 'westminster', 'soho', 'mayfair', 'covent garden', 'city of london', 'marylebone', 'fitzrovia', 'holborn', 'bloomsbury', 'paddington', 'pimlico', 'belgravia', 'victoria london', 'kings cross', "king's cross", 'waterloo', 'south bank', 'lambeth north'];
const OUTSIDE_NAMES = ['manchester','birmingham','liverpool','leeds','glasgow','edinburgh','cardiff','bristol','belfast','newcastle','sheffield','nottingham','brighton','oxford','cambridge','reading','milton keynes','southampton','portsmouth','norwich','york','leicester','coventry','northern ireland','scotland','wales','dublin','craigavon'];

function extractPostcode(text) {
  const m = String(text).toUpperCase().match(/\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})?\b/);
  if (!m) return null;
  // avoid matching things like "2 bed" — district must start with a letter (already) and contain a digit
  return { district: m[1], full: m[2] ? m[1] + ' ' + m[2] : m[1], complete: !!m[2] };
}
function miles(a, b, c, d) {
  const R = 3958.8, r = x => x * Math.PI / 180;
  const dLat = r(c - a), dLng = r(d - b);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
async function lookupPostcode(pc) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 4000);
  try {
    const path = pc.complete ? '/postcodes/' + encodeURIComponent(pc.full.replace(' ', '')) : '/outcodes/' + encodeURIComponent(pc.district);
    const r = await fetch('https://api.postcodes.io' + path, { signal: ctrl.signal });
    if (r.status === 404) return { found: false };
    if (!r.ok) return null;
    const j = await r.json();
    const res = j.result || {};
    return { found: true, lat: res.latitude, lng: res.longitude, district: (res.outcode || pc.district).toUpperCase(), admin: res.admin_district || (res.admin_district && res.admin_district[0]) || '' };
  } catch (e) { return null; }
  finally { clearTimeout(t); }
}
// returns { status: 'in'|'central'|'out'|'unknown', label, miles }
async function checkArea(text) {
  const raw = clean(text, 200);
  const low = raw.toLowerCase();
  const pc = extractPostcode(raw);
  if (pc) {
    const info = await lookupPostcode(pc);
    const district = (info && info.district) || pc.district;
    if (CENTRAL_DISTRICTS.has(district)) return { status: 'central', label: pc.full };
    if (info && info.found === false) {
      // maybe an outcode typed with full? fall through to name check
    } else if (info && typeof info.lat === 'number') {
      const d = miles(KB.serviceArea.centre.lat, KB.serviceArea.centre.lng, info.lat, info.lng);
      return { status: d <= KB.serviceArea.radiusMiles ? 'in' : 'out', label: pc.full, miles: Math.round(d) };
    }
    return { status: 'unknown', label: pc.full };
  }
  if (CENTRAL_NAMES.some(n => low.includes(n))) return { status: 'central', label: raw };
  const listed = KB.serviceArea.areasListed.find(a => low.includes(a.toLowerCase()));
  if (listed) return { status: 'in', label: listed };
  if (['north finchley', 'finchley', 'london'].some(n => low === n)) return { status: low === 'london' ? 'unknown' : 'in', label: raw };
  if (OUTSIDE_NAMES.some(n => low.includes(n))) return { status: 'out', label: raw };
  return { status: 'unknown', label: raw };
}
function areaSentence(a) {
  if (!a) return '';
  if (a.status === 'in') return 'Good news — ' + a.label + ' is within our service area (30 miles from North Finchley, N12, excluding Central London).';
  if (a.status === 'central') return 'Thank you. ' + a.label + ' looks like it is in Central London, which is outside the area we currently cover (30 miles from North Finchley, N12, excluding Central London). You’re welcome to leave your details and the team can confirm.';
  if (a.status === 'out') return 'Thank you. ' + a.label + ' looks like it may be outside our service area (30 miles from North Finchley, N12, excluding Central London). You’re welcome to leave your details and the team can confirm.';
  return 'Thanks. The team will confirm whether ' + (a.label || 'your area') + ' is covered (we cover 30 miles from North Finchley, N12, excluding Central London).';
}

// ---------- lead formatting ----------
const LEAD_FIELDS = [
  ['jobType', 'Job type'], ['propertyType', 'Property type'], ['postcode', 'Postcode / area'], ['areaStatus', 'Service area check'],
  ['scope', 'Scope / size'], ['timing', 'Desired timing'], ['budget', 'Budget range'], ['name', 'Name'], ['phone', 'Phone'],
  ['email', 'Email'], ['bestTime', 'Best time to call'], ['photos', 'Photos'], ['notes', 'Notes']
];
const AREA_LABEL = { in: 'Within service area', central: 'Central London (excluded) — team to confirm', out: 'Possibly outside service area — team to confirm', unknown: 'Not confirmed — team to check' };
function leadRows(lead, type) {
  const rows = [];
  if (type === 'callback') {
    [['name', 'Name'], ['phone', 'Phone'], ['bestTime', 'Best time to call'], ['notes', 'Note']].forEach(([k, l]) => rows.push([l, clean(lead[k]) || '—']));
    return rows;
  }
  LEAD_FIELDS.forEach(([k, l]) => {
    let v = clean(lead[k], 1000);
    if (k === 'areaStatus') v = lead.areaStatus ? (AREA_LABEL[lead.areaStatus] || lead.areaStatus) : '';
    if (v) rows.push([l, v]);
  });
  return rows;
}
function leadText(lead, type) {
  const title = type === 'callback' ? 'Callback request from the website chat' : 'Quote request from the website chat';
  return title + '\n\n' + leadRows(lead, type).map(([l, v]) => l + ': ' + v).join('\n') + '\n\nSent from the Om & Sky Limited website chat (omskybuiltright.co.uk).';
}
function leadHtml(lead, type) {
  const title = type === 'callback' ? 'Callback request from the website chat' : 'New quote request from the website chat';
  const rows = leadRows(lead, type).map(([l, v]) => '<tr><td style="padding:8px 12px;border-bottom:1px solid #e6e3dc;color:#6b6f78;white-space:nowrap;vertical-align:top">' + esc(l) + '</td><td style="padding:8px 12px;border-bottom:1px solid #e6e3dc;color:#15171c">' + esc(v).replace(/\n/g, '<br>') + '</td></tr>').join('');
  const phone = clean(lead.phone);
  return '<div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;margin:0 auto;border:1px solid #e6e3dc;border-radius:12px;overflow:hidden">' +
    '<div style="background:#0f1115;color:#e2bf6a;padding:18px 20px"><div style="font-size:18px;font-weight:bold">Om &amp; Sky Limited</div><div style="color:#f4f3ef;font-size:14px;margin-top:4px">' + esc(title) + '</div></div>' +
    '<table style="width:100%;border-collapse:collapse;font-size:14px">' + rows + '</table>' +
    (phone ? '<div style="padding:14px 20px"><a href="tel:' + esc(phone.replace(/\s/g, '')) + '" style="background:#c9a24a;color:#141414;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Call ' + esc(phone) + '</a></div>' : '') +
    '<div style="padding:10px 20px;background:#f6f5f2;color:#6b6f78;font-size:12px">Sent automatically from the website chat. The visitor agreed to be contacted about their enquiry.</div></div>';
}
function whatsappUrl(lead, type) {
  const intro = type === 'callback' ? 'Hi Om & Sky Limited, I would like a callback.' : 'Hi Om & Sky Limited, here is my quote request from your website chat.';
  return 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(intro + '\n\n' + leadRows(lead, type).map(([l, v]) => l + ': ' + v).join('\n'));
}
async function sendEmail(lead, type) {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.LEAD_TO_EMAIL || TO_EMAIL_DEFAULT;
  const from = process.env.RESEND_FROM_EMAIL || '';
  if (!key || !from) {
    console.log('[chat] email not configured (' + (!key ? 'RESEND_API_KEY missing' : 'RESEND_FROM_EMAIL missing') + '); ' + type + ' lead not emailed');
    return { status: 'not_configured', message: 'Email not configured' };
  }
  const subject = (type === 'callback' ? 'Callback request' : 'Quote request') + ' — website chat — ' + (clean(lead.name) || 'visitor') + (lead.postcode ? ' — ' + clean(lead.postcode, 60) : '');
  const payload = { from, to: [to], subject, html: leadHtml(lead, type), text: leadText(lead, type) };
  if (lead.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) payload.reply_to = lead.email;
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    if (!r.ok) { const t = await r.text(); console.log('[chat] email send failed', r.status, t.slice(0, 200)); return { status: 'failed', message: 'Email could not be sent' }; }
    return { status: 'sent', message: 'Email sent' };
  } catch (e) { console.log('[chat] email error', e && e.message); return { status: 'failed', message: 'Email could not be sent' }; }
}

// ---------- scripted guided flow ----------
const STEPS = ['jobType', 'propertyType', 'postcode', 'scope', 'timing', 'budget', 'name', 'phone', 'email', 'bestTime', 'photos', 'consent'];
const QUESTIONS = {
  jobType: 'Happy to help with a quote. What kind of work are you planning?',
  propertyType: 'Is the property a house, a flat, or a business premises?',
  postcode: 'What is the postcode or area of the property?',
  scope: 'Could you briefly describe the size or scope of the work? For example, number of rooms, or what you’d like changed.',
  timing: 'When would you like the work to start?',
  budget: 'Do you have a budget range in mind? This is optional — you can skip it.',
  name: 'Thanks. What’s your name?',
  phone: 'And the best phone number to reach you on?',
  email: 'Would you like to add an email address? This is optional — you can skip it.',
  bestTime: 'When is the best time to call you?',
  photos: 'Photos help the team understand the space. You can send them on WhatsApp to ' + PHONE + ' after this chat. Anything else you’d like to add?',
  consent: 'Please check the summary below. Tick the consent box and press “Send my request” so the team can contact you about your enquiry.'
};
const CHIPS = {
  jobType: ['Full renovation', 'Kitchen', 'Bathroom', 'Loft conversion', 'Gas works / boiler', 'Decorating / painting', 'Quote Check'],
  propertyType: ['House', 'Flat', 'Business premises'],
  timing: ['As soon as possible', 'Within 1–3 months', 'Later / flexible'],
  budget: ['Skip'],
  email: ['Skip'],
  bestTime: ['Morning', 'Afternoon', 'Evening', 'Any time'],
  photos: ['I’ll send photos on WhatsApp', 'No photos']
};
const MENU = ['Get a quote', 'Services', 'Areas we cover', 'Request a callback'];

function faqAnswer(text) {
  const t = text.toLowerCase();
  if (/(price|cost|how much|quote price|estimate|£|budget for)/.test(t) && !/budget range/.test(t)) return 'Prices depend on the work involved, so I can’t give a price here. The team can discuss your project and prepare a quote — would you like to request a quote or a callback?';
  if (/(gas safe|gas)/.test(t) && /(number|reg)/.test(t)) return 'Om & Sky Limited is Gas Safe registered for gas work. I don’t have the registration number to hand, but the team can confirm it — would you like a callback?';
  if (/quote check|already have a quote|check (a|my) quote|second opinion/.test(t)) return KB.quoteCheck.description + ' Message “QUOTE” on WhatsApp (' + PHONE + ') for pricing and availability.';
  if (/warrant|guarantee/.test(t)) return 'Yes. Om & Sky Limited provides a 2-year warranty on its work. Please discuss the warranty terms with the team before your project begins.';
  if (/review|rating|feedback|recommend/.test(t)) return 'Om & Sky Limited is rated 5/5 from 54 reviews — feedback from real customers.';
  if (/area|cover|where|location|postcode|mile|travel|central london/.test(t)) return KB.serviceArea.description + ' Areas we cover include ' + KB.serviceArea.areasListed.join(', ') + '. If your area isn’t listed, send your postcode and the team will confirm.';
  if (/hour|open|when can|24|available|weekend/.test(t)) return 'Our contact line is available 24/7 on ' + PHONE + '. You can also use WhatsApp, email ' + KB.contact.email + ', or this chat at any time.';
  if (/loft/.test(t)) return 'Yes, we do loft conversions — turning the unused loft into a bedroom, home office or living space, from design to the finished space.';
  if (/gas|boiler/.test(t)) return 'Yes. We install, service and repair boilers and gas appliances, and carry out gas pipework. Om & Sky Limited is Gas Safe registered.';
  if (/service|what do you do|offer|kitchen|bathroom|decorat|paint|floor|carpent|plumb|electric|renovat/.test(t) && !/quote/.test(t)) return 'We offer full-scale renovations for homes and businesses, including kitchen installations, bathroom installations, interior decorating, painting, flooring, carpentry, plumbing, electrical works, gas works (Gas Safe registered) and loft conversions.';
  if (/how long|timeframe|duration|take/.test(t)) return 'It depends on the size of the project and the work involved. The team will discuss the expected timeframe with you when planning your renovation.';
  if (/business|commercial|office|shop/.test(t)) return 'Yes. Om & Sky Limited carries out full-scale renovations for both domestic and commercial clients.';
  if (/experience|years|about|who are/.test(t)) return 'Om & Sky Limited is a London-based renovation company with over 18 years of experience across multiple trades. One team handles your full home or business renovation, from start to finish.';
  if (/contact|phone|call|email|whatsapp|number/.test(t)) return 'You can call or WhatsApp ' + PHONE + ' (24/7), or email ' + KB.contact.email + '. You can also request a callback here.';
  if (/photo|picture|image/.test(t)) return 'Photos help the team understand the space. You can send them on WhatsApp to ' + PHONE + '.';
  if (/^(hi|hello|hey|good (morning|afternoon|evening))\b/.test(t)) return 'Hello! I can answer questions about our renovation services and areas, help you request a quote, or arrange a callback. What would you like to do?';
  if (/thank/.test(t)) return 'You’re welcome! Is there anything else I can help with?';
  return null;
}

function validPhone(s) { const d = String(s).replace(/[^\d+]/g, ''); return /^\+?\d{9,15}$/.test(d); }
function validEmail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s).trim()); }
function isSkip(s) { return /^(skip|no|nope|none|n\/a|no thanks|prefer not.*|-)$/i.test(String(s).trim()); }

function summaryCard(lead) {
  return leadRows(lead, 'quote').map(([l, v]) => l + ': ' + v);
}

async function scripted(state, text, action) {
  state = state && typeof state === 'object' ? state : {};
  state.lead = state.lead && typeof state.lead === 'object' ? state.lead : {};
  const lead = state.lead;
  const t = clean(text, MAX_MSG);
  const low = t.toLowerCase();

  if (action === 'start' || (!state.step && !t)) {
    return { reply: 'Hello! I’m the Om & Sky Limited assistant, available 24/7. I can answer questions about our renovation services, help you request a quote, or arrange a callback from the team.', chips: MENU, state: { step: 'menu', lead: {} } };
  }
  if (/^(cancel|stop|start over|restart|menu)$/i.test(low)) {
    return { reply: 'No problem. What would you like to do?', chips: MENU, state: { step: 'menu', lead: {} } };
  }
  if (/request (a )?(human )?call ?back|call me back|callback/i.test(low) && state.step !== 'name' && !STEPS.slice(6).includes(state.step)) {
    return { reply: 'Of course — please fill in the short callback form and the team will call you back.', openCallback: true, chips: [], state };
  }

  // not in quote flow: answer questions / route
  if (!state.step || state.step === 'menu' || state.step === 'done') {
    if (/quote|estimate|price|get a quote|book|start a project/i.test(low) && !/quote check/i.test(low)) {
      state = { step: 'jobType', lead: {} };
      return { reply: QUESTIONS.jobType, chips: CHIPS.jobType, state };
    }
    if (/quote check/i.test(low)) {
      return { reply: faqAnswer('quote check') + '\n\nWould you like me to pass a Quote Check request to the team?', chips: ['Get a quote', 'Request a callback'], state: { step: 'menu', lead: {} } };
    }
    const a = faqAnswer(t);
    return { reply: a || 'Thanks for your message. I can help with our services, the areas we cover, a quote request, or a callback from the team. For anything specific, the team can call you back.', chips: MENU, state: { step: 'menu', lead: {} } };
  }

  // inside quote flow
  let step = state.step;
  // allow side questions mid-flow if clearly a question and not an expected answer
  if (/\?$/.test(t) && !['name', 'phone', 'email', 'postcode'].includes(step)) {
    const a = faqAnswer(t);
    if (a) return { reply: a + '\n\n' + QUESTIONS[step], chips: CHIPS[step] || [], state };
  }
  let prefix = '';
  switch (step) {
    case 'jobType': lead.jobType = t; break;
    case 'propertyType': lead.propertyType = t; break;
    case 'postcode': {
      lead.postcode = t;
      const area = await checkArea(t);
      lead.areaStatus = area.status;
      prefix = areaSentence(area) + ' ';
      break;
    }
    case 'scope': lead.scope = t; break;
    case 'timing': lead.timing = t; break;
    case 'budget': if (!isSkip(t)) lead.budget = t; break;
    case 'name': if (t.length < 2) return { reply: 'Please tell me your name.', chips: [], state }; lead.name = t; break;
    case 'phone': if (!validPhone(t)) return { reply: 'That doesn’t look like a full phone number. Please enter a phone number the team can call, for example 07xxx xxxxxx.', chips: [], state }; lead.phone = t; break;
    case 'email': if (!isSkip(t)) { if (!validEmail(t)) return { reply: 'That email doesn’t look right. Please check it, or press Skip.', chips: ['Skip'], state }; lead.email = t; } break;
    case 'bestTime': lead.bestTime = t; break;
    case 'photos': lead.photos = t; break;
    default: break;
  }
  const idx = STEPS.indexOf(step);
  const next = STEPS[Math.min(idx + 1, STEPS.length - 1)];
  state.step = next;
  const out = { reply: prefix + QUESTIONS[next], chips: CHIPS[next] || [], state };
  if (next === 'consent') { out.showConsent = true; out.summary = summaryCard(lead); out.chips = []; }
  return out;
}

// ---------- AI mode ----------
function aiConfig() {
  const provider = (process.env.AI_PROVIDER || '').toLowerCase();
  if ((provider === 'xai' || (!provider && !process.env.OPENAI_API_KEY)) && process.env.XAI_API_KEY) {
    return { name: 'xai', key: process.env.XAI_API_KEY, base: process.env.AI_BASE_URL || 'https://api.x.ai/v1', model: process.env.AI_MODEL || 'grok-4-fast-non-reasoning' };
  }
  if (process.env.OPENAI_API_KEY && provider !== 'scripted') {
    return { name: 'openai', key: process.env.OPENAI_API_KEY, base: process.env.AI_BASE_URL || 'https://api.openai.com/v1', model: process.env.AI_MODEL || 'gpt-4o-mini' };
  }
  if (process.env.AI_API_KEY && process.env.AI_BASE_URL) {
    return { name: provider || 'custom', key: process.env.AI_API_KEY, base: process.env.AI_BASE_URL, model: process.env.AI_MODEL || 'gpt-4o-mini' };
  }
  return null;
}
function systemPrompt() {
  return [
    'You are the 24/7 website assistant of ' + KB.company + ', a renovation company. Be warm, concise (max ~80 words) and professional.',
    'Answer ONLY from the COMPANY FACTS below. If the answer is not in the facts, say you don’t have that information and offer a callback from the team or the phone line ' + PHONE + '.',
    'Never invent prices, quotes, discounts, start dates, availability, timeframes, Gas Safe registration numbers, insurance, accreditations, addresses or promises. Never confirm bookings. Never mention MyBuilder or any review platform; say "feedback from real customers".',
    'Never ask for payment details, passwords or ID. Do not give legal, structural or safety advice beyond the facts; for gas emergencies advise calling the National Gas Emergency line 0800 111 999.',
    'Default language is English. If the visitor writes in another language, reply in that language.',
    'Lead pre-qualification: when the visitor wants a quote or estimate, collect conversationally, one or two questions at a time: job type, property type, postcode/area, rough scope/size, desired timing, budget range (optional), name, phone, email (optional), best time to call, and a photo note (they can send photos via WhatsApp to ' + PHONE + ').',
    'When the visitor gives a postcode or area, set area_query to exactly what they wrote so the system can check the service area; the system will tell you the result. Service area: ' + KB.serviceArea.description,
    'Keep every collected detail in "lead" (cumulative). When all required details (job type, postcode/area, name, phone) are collected, set show_consent=true and ask the visitor to review the summary, tick the consent box and press send. Never claim the request was sent.',
    'If the visitor wants a human callback, set open_callback=true.',
    'Return ONLY a JSON object: {"reply": string, "chips": string[] (max 5 short quick replies, optional), "lead": object with any of jobType, propertyType, postcode, scope, timing, budget, name, phone, email, bestTime, photos, notes, "area_query": string|null, "show_consent": boolean, "open_callback": boolean}.',
    'COMPANY FACTS:\n' + JSON.stringify(KB)
  ].join('\n');
}
async function aiReply(cfg, history, state) {
  const msgs = [{ role: 'system', content: systemPrompt() }];
  if (state && state.lead && Object.keys(state.lead).length) msgs.push({ role: 'system', content: 'Details collected so far: ' + JSON.stringify(state.lead) });
  history.slice(-16).forEach(m => msgs.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: clean(m.content, MAX_MSG) }));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(cfg.base.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Authorization': 'Bearer ' + cfg.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: cfg.model, messages: msgs, temperature: 0.3, max_tokens: 500, response_format: { type: 'json_object' } })
    });
    if (!r.ok) { console.log('[chat] ai error', cfg.name, r.status); return null; }
    const j = await r.json();
    const txt = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
    if (!txt) return null;
    try { return JSON.parse(txt); } catch (e) { return { reply: String(txt).slice(0, 1200) }; }
  } catch (e) { console.log('[chat] ai exception', e && e.message); return null; }
  finally { clearTimeout(timer); }
}
function sanitizeLead(src, dst) {
  dst = dst || {};
  if (!src || typeof src !== 'object') return dst;
  ['jobType', 'propertyType', 'postcode', 'scope', 'timing', 'budget', 'name', 'phone', 'email', 'bestTime', 'photos', 'notes', 'areaStatus'].forEach(k => {
    const v = clean(src[k], k === 'scope' || k === 'notes' || k === 'photos' ? 800 : 200);
    if (v) dst[k] = v;
  });
  return dst;
}

// ---------- main ----------
async function main(event) {
  const method = String((event.http && event.http.method) || event.method || 'post').toLowerCase();
  const origin = originOf(event);
  const cors = corsHeaders(origin);
  if (method === 'options') return { statusCode: 204, headers: cors.headers };
  if (method === 'get') {
    const cfg = aiConfig();
    return resp(200, { ok: true, mode: cfg ? 'ai' : 'scripted', email: process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL ? 'configured' : 'not_configured' }, cors.headers);
  }
  if (method !== 'post') return resp(405, { error: 'Method not allowed' }, cors.headers);
  if (origin && !cors.ok) return resp(403, { error: 'Origin not allowed' }, cors.headers);

  let body = event;
  if (typeof event.__ow_body === 'string') {
    try { const raw = Buffer.from(event.__ow_body, 'base64').toString('utf8'); if (raw.length > MAX_BODY) return resp(413, { error: 'Request too large' }, cors.headers); body = JSON.parse(raw); } catch (e) { body = event; }
  }
  if (JSON.stringify(body).length > MAX_BODY) return resp(413, { error: 'Request too large' }, cors.headers);

  // honeypot: bots fill hidden field. Pretend success, do nothing.
  if (clean(body.website || body.hp, 200)) return resp(200, { reply: 'Thank you.', chips: [], state: body.state || {} }, cors.headers);

  if (rateLimited(clientIp(event))) return resp(429, { error: 'Too many requests. Please wait a few minutes, or call ' + PHONE + '.' }, cors.headers);

  const action = clean(body.action, 30) || 'message';
  const state = body.state && typeof body.state === 'object' ? body.state : {};
  state.lead = sanitizeLead(state.lead, {});
  const turns = (Number(state.turns) || 0) + 1;
  if (turns > MAX_TURNS) return resp(200, { reply: 'We’ve covered a lot in this chat. Please call ' + PHONE + ' or request a callback and the team will help you directly.', chips: ['Request a callback'], state: { step: 'menu', lead: {}, turns: 0 }, mode: 'limit' }, cors.headers);

  try {
    if (action === 'submit_lead' || action === 'submit_callback') {
      const type = action === 'submit_callback' ? 'callback' : 'quote';
      const lead = sanitizeLead(body.lead, sanitizeLead(state.lead, {}));
      if (body.consent !== true) return resp(400, { error: 'Please tick the consent box so the team can contact you about your enquiry.' }, cors.headers);
      if (!lead.name || lead.name.length < 2) return resp(400, { error: 'Please add your name.' }, cors.headers);
      if (!validPhone(lead.phone || '')) return resp(400, { error: 'Please add a valid phone number.' }, cors.headers);
      if (lead.email && !validEmail(lead.email)) return resp(400, { error: 'Please check the email address.' }, cors.headers);
      if (type === 'quote' && !lead.jobType) return resp(400, { error: 'Please tell us what kind of work you need.' }, cors.headers);
      if (lead.postcode) { const a = await checkArea(lead.postcode); lead.areaStatus = a.status; }
      const email = await sendEmail(lead, type);
      const wa = whatsappUrl(lead, type);
      let reply;
      if (email.status === 'sent') reply = type === 'callback' ? 'Thank you, ' + lead.name + '. Your callback request has been sent to the team.' : 'Thank you, ' + lead.name + '. Your quote request has been sent to the team.';
      else reply = 'Thank you, ' + lead.name + '. Your request is ready. You can also send it to the team on WhatsApp with the button below, or call ' + PHONE + '.';
      if (email.status !== 'sent') reply += ' (Test version: email delivery is not switched on yet.)';
      return resp(200, { reply, emailStatus: email.status, whatsappUrl: wa, summary: leadRows(lead, type), state: { step: 'done', lead: {}, turns }, done: true }, cors.headers);
    }

    const text = clean(body.message, MAX_MSG + 1);
    if (text.length > MAX_MSG) return resp(400, { error: 'Your message is too long. Please keep it under ' + MAX_MSG + ' characters.' }, cors.headers);

    const cfg = aiConfig();
    if (cfg && action !== 'start') {
      const history = Array.isArray(body.history) ? body.history.slice(-16) : [];
      if (!history.length && text) history.push({ role: 'user', content: text });
      const out = await aiReply(cfg, history, state);
      if (out && out.reply) {
        const lead = sanitizeLead(out.lead, Object.assign({}, state.lead));
        let reply = clean(out.reply, 1500);
        const aq = clean(out.area_query, 200);
        if (aq && (!lead.postcode || lead.postcode !== aq || !lead.areaStatus)) {
          lead.postcode = lead.postcode || aq;
          const a = await checkArea(aq);
          lead.areaStatus = a.status;
          if (a.status !== 'in' && !/central london|outside|confirm/i.test(reply)) reply += ' ' + areaSentence(a);
        } else if (lead.postcode && !lead.areaStatus) {
          lead.areaStatus = (await checkArea(lead.postcode)).status;
        }
        const res = { reply, chips: Array.isArray(out.chips) ? out.chips.slice(0, 5).map(c => clean(c, 40)).filter(Boolean) : [], state: { step: 'ai', lead, turns }, mode: 'ai' };
        if (out.open_callback) res.openCallback = true;
        if (out.show_consent) { res.showConsent = true; res.summary = summaryCard(lead); }
        return resp(200, res, cors.headers);
      }
      console.log('[chat] ai unavailable, using scripted fallback');
    } else if (cfg && action === 'start') {
      const s = await scripted({ turns }, '', 'start');
      s.state.turns = turns; s.mode = 'ai';
      return resp(200, s, cors.headers);
    }

    const s = await scripted(Object.assign({}, state), text, action);
    s.state.turns = turns;
    s.mode = 'scripted';
    return resp(200, s, cors.headers);
  } catch (e) {
    console.log('[chat] error', e && e.stack);
    return resp(500, { error: 'Something went wrong. Please call ' + PHONE + ' or request a callback.' }, cors.headers);
  }
}

exports.main = main;
exports._test = { checkArea, extractPostcode, whatsappUrl, leadText };
