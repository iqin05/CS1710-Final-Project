import * as d3 from 'd3';
import { ALL, GOAL, f$, fK, fN, fPct, fMo, calc, fieldRow, fieldShares, metrosInField, monthsToSave } from '#lib/data.js';

// The words of the scrollytelling steps, computed from the data and the reader's two offers so the
// narrative follows whatever offers they set. Each function returns plain strings; the page lays
// them out. Visuals live in their own components.

const ord = (n) => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : Math.min(n % 10, 4) % 4] || 'th');
/** Pearson correlation of two equal-length number arrays. */
export const corr = (xs, ys) => {
	const mx = d3.mean(xs);
	const my = d3.mean(ys);
	const num = d3.sum(xs.map((x, i) => (x - mx) * (ys[i] - my)));
	return num / Math.sqrt(d3.sum(xs.map((x) => (x - mx) ** 2)) * d3.sum(ys.map((y) => (y - my) ** 2)));
};
const fieldName = (f) => (f === ALL ? 'any field' : f);

/** The two offer cities' rows, A then B. */
export const cities = (data, offers) => [data.byCity[offers.A.city], data.byCity[offers.B.city]];

/**
 * Step: is there work in my field? (Offer A's field drives the jobs view.) Two measures, matching
 * the chart's toggle: total entry-level jobs (how many openings there are) and entry-level jobs
 * per 1,000 local jobs (how big a part the field plays in the local economy, so big and small
 * metros compare fairly).
 */
export function jobsForMe(data, offers) {
	const field = offers.A.field;
	const rows = data.cities
		.map((c) => ({ c, f: fieldRow(data, c.city, field) }))
		.filter((r) => r.f)
		.map((r) => ({ ...r, per: (r.f.jobs / r.c.totalJobs) * 1000 }));
	const byJobs = [...rows].sort((p, q) => q.f.jobs - p.f.jobs);
	const byPer = [...rows].sort((p, q) => q.per - p.per);
	const rank = (city) => byJobs.findIndex((r) => r.c.city === city) + 1;
	const perRank = (city) => byPer.findIndex((r) => r.c.city === city) + 1;
	const [a, b] = cities(data, offers);
	const ja = fieldRow(data, a.city, field)?.jobs ?? 0;
	const jb = fieldRow(data, b.city, field)?.jobs ?? 0;
	const [more, fewer, jm, jf] = ja >= jb ? [a, b, ja, jb] : [b, a, jb, ja];
	const pa = (ja / a.totalJobs) * 1000;
	const pb = (jb / b.totalJobs) * 1000;
	// How the per-1,000 view changes the total-jobs picture: the leader flips, the gap shrinks to
	// less than half (as a ratio), or it holds.
	const perMoreIsSame = pa >= pb === ja >= jb;
	const perRatio = Math.max(pa, pb) / Math.max(1e-9, Math.min(pa, pb));
	const shift = !perMoreIsSame ? 'flips' : jf && perRatio < jm / jf / 2 ? 'narrows' : 'holds';
	return {
		field,
		label: fieldName(field),
		named: field !== ALL,
		total: rows.length,
		rankA: rank(a.city),
		rankB: rank(b.city),
		jobsA: fN(ja),
		jobsB: fN(jb),
		ratio: jf ? d3.format('.1f')(jm / jf) : null,
		more: more.city,
		fewer: fewer.city,
		perA: d3.format('.0f')(pa),
		perB: d3.format('.0f')(pb),
		perRankA: perRank(a.city),
		perRankB: perRank(b.city),
		perMedian: d3.format('.0f')(d3.median(rows, (r) => r.per)),
		shift
	};
}

/** Step: does more opportunity mean more pay, in my field? */
export function payVsJobs(data, offers) {
	const field = offers.A.field;
	const rows = data.cities.map((c) => fieldRow(data, c.city, field)).filter(Boolean);
	const r = corr(rows.map((f) => Math.log(f.jobs)), rows.map((f) => f.salary));
	const [a, b] = cities(data, offers);
	const fa = fieldRow(data, a.city, field);
	const fb = fieldRow(data, b.city, field);
	// The metro with the highest typical (25th-percentile) entry salary in the field.
	const top = d3.greatest(
		data.cities.map((c) => ({ city: c.city, f: fieldRow(data, c.city, field) })).filter((d) => d.f),
		(d) => d.f.salary
	);
	return {
		label: fieldName(field),
		strength: Math.abs(r) < 0.3 ? 'barely' : Math.abs(r) < 0.6 ? 'only loosely' : 'fairly closely',
		salA: fa ? f$(fa.salary) : '—',
		salB: fb ? f$(fb.salary) : '—',
		topCity: top.city,
		topSal: f$(top.f.salary)
	};
}

/** A field in a city's top three at least this many times its national share is a regional standout. */
const STANDOUT = 1.4;

/**
 * Each offer city's regional standout, if it has one: the field in its top three whose share of the
 * city's entry-level jobs is furthest above that field's national share (all metros pooled), when
 * that is at least STANDOUT times. Returns [{ city, best: { field, share, jobs, ratio } }].
 */
export function regionalStandouts(data, offers) {
	const total = d3.sum(data.cities, (c) => c.jobs);
	const national = (f) => d3.sum(data.cities, (c) => data.byField[c.city]?.[f]?.jobs ?? 0) / total;
	return [...new Set([offers.A.city, offers.B.city])]
		.map((city) => {
			const best = fieldShares(data, city)
				.slice(0, 3)
				.map((r) => ({ ...r, ratio: r.share / national(r.field) }))
				.sort((p, q) => q.ratio - p.ratio)[0];
			return { city, best };
		})
		.filter((d) => d.best.ratio >= STANDOUT);
}

/**
 * Step: what do the offer cities hire for? One short paragraph: the offers' field in each city, then
 * whether that matches the national pattern, then the regional standout. The national leader is the
 * field ranked #1 in the most metros; a standout is the field in a city's top three whose share of
 * the city's entry-level jobs is furthest above its national share (all metros pooled), when that is
 * at least STANDOUT times.
 */
export function hiringMix(data, offers) {
	const N = data.cities.length;
	const shares = new Map(data.cities.map((c) => [c.city, fieldShares(data, c.city)]));
	const total = d3.sum(data.cities, (c) => c.jobs);
	const national = (f) => d3.sum(data.cities, (c) => data.byField[c.city]?.[f]?.jobs ?? 0) / total;
	const leads = d3.rollup([...shares.values()], (v) => v.length, (rows) => rows[0].field);
	const [leader, n] = [...leads].sort((p, q) => q[1] - p[1])[0];

	// The offers' field in each city.
	const field = offers.A.field;
	const [a, b] = [offers.A.city, offers.B.city];
	const pos = (city) => {
		const rows = shares.get(city);
		const k = rows.findIndex((r) => r.field === field);
		return { rank: k + 1, share: fPct(rows[k]?.share ?? 0) };
	};
	const [pa, pb] = [pos(a), pos(b)];
	let s;
	if (field === ALL) s = '';
	else if (a === b) s = `${field} is #${pa.rank} among ${a}'s entry-level fields, at ${pa.share} of new-grad jobs. `;
	else if (pa.rank === pb.rank)
		s = `${field} is the #${pa.rank} entry-level field in both cities: ${pa.share} of new-grad jobs in ${a} and ${pb.share} in ${b}. `;
	else s = `${field} is the #${pa.rank} entry-level field in ${a} (${pa.share} of new-grad jobs) and #${pb.rank} in ${b} (${pb.share}). `;

	// National pattern: "That's the trend nationwide" when the field leads in both cities and nationally.
	const most = n > N / 2 ? 'most' : 'more';
	s +=
		field === leader && pa.rank === 1 && pb.rank === 1
			? "That's the trend nationwide"
			: `Nationally, ${leader} is the top new-grad field in ${most} major U.S. metros${most === 'more' ? ' than any other field' : ''}`;

	// The regional standouts.
	const standouts = regionalStandouts(data, offers);
	const x = (d) => d3.format('.1f')(d.best.ratio) + '×';
	if (standouts.length === 1)
		s += `; the standout is ${standouts[0].city}'s ${standouts[0].best.field}, at ${x(standouts[0])} its usual national share`;
	else if (standouts.length)
		s += `; the standouts are ${standouts.map((d) => `${d.city}'s ${d.best.field} (${x(d)} its usual national share)`).join(' and ')}`;
	return s + '.';
}

/** Step: where will I live? */
export function rent(data, offers) {
	const ms = ['A', 'B'].map((k) => calc(data, offers[k].city, offers[k].salary));
	const [hi, lo] = ms[0].housing >= ms[1].housing ? ms : [ms[1], ms[0]];
	const xs = data.cities.map((d) => d.housing);
	// Rent share on each metro's typical salary in the offers' field.
	const metros = metrosInField(data, offers.A.field);
	const r = corr(metros.map((d) => d.housing), metros.map((d) => d.rentShare));
	return {
		hi: hi.c.city,
		lo: lo.c.city,
		rentHi: f$(hi.housing),
		rentLo: f$(lo.housing),
		diff: f$(hi.housing - lo.housing),
		median: f$(d3.median(xs)),
		shareA: fPct(ms[0].rentShare),
		shareB: fPct(ms[1].rentShare),
		bite: r > 0.3
	};
}

/** Step: how will I get to work? */
export function commute(data, offers) {
	const [a, b] = cities(data, offers);
	const carFree = (c) => c.transit + c.walk;
	const [driver, rider] = carFree(a) >= carFree(b) ? [b, a] : [a, b];
	return {
		a: a.city,
		b: b.city,
		minA: Math.round(a.commute),
		minB: Math.round(b.commute),
		median: Math.round(d3.median(data.cities, (d) => d.commute)),
		rider: rider.city,
		riderShare: fPct(carFree(rider)),
		driver: driver.city,
		driveAlone: fPct(driver.driveAlone)
	};
}

/** Step: what's actually left each month, and how long to $10,000? (at the offered salaries) */
export function savings(data, offers) {
	return ['A', 'B'].map((k) => {
		const m = calc(data, offers[k].city, offers[k].salary);
		return { k, city: offers[k].city, salary: f$(offers[k].salary), left: m.savings, months: m.months, monthsTxt: fMo(m.months) };
	});
}

/**
 * The savings step's closing paragraph, as [text, bold] pieces, kept short: the metro that reaches
 * the $10,000 goal fastest (bold), how the two offer cities compare, and how many metros never get
 * there. Every metro is on its typical entry salary in the offers' field. Times are in words, never
 * as ratios (a near-zero savings rate makes ratios absurd).
 */
export function savingsSummary(data, offers) {
	const field = offers.A.field;
	const all = metrosInField(data, field).map((c) => ({ ...c, months: monthsToSave(c.savings) }));
	const fin = all.filter((d) => isFinite(d.months)).sort((p, q) => p.months - q.months);
	const never = all.length - fin.length;
	if (!fin.length) return [['On a typical entry salary in this field, no metro meets the monthly budget.', false]];
	const inWords = (m) =>
		m < 24 ? `${d3.format('.1f')(m)} months` : m / 12 < 100 ? `${d3.format('.1f')(m / 12)} years` : 'over a century';
	const fast = fin[0];
	const isOffer = (d) => d.city === offers.A.city || d.city === offers.B.city;
	const parts = [
		[
			isOffer(fast)
				? `${fast.city} saves ${f$(GOAL)} faster than any other metro, in ${inWords(fast.months)}.`
				: `${fast.city} saves ${f$(GOAL)} the fastest of any metro, in ${inWords(fast.months)}.`,
			true
		]
	];
	// The two offer cities, the higher-paying one first. Skipped when either has no data in the
	// field, or both pay the same.
	const a = all.find((d) => d.city === offers.A.city);
	const b = all.find((d) => d.city === offers.B.city);
	let offerTxt = '';
	if (a && b && a !== b && a.salary !== b.salary) {
		const [hi, lo] = a.salary > b.salary ? [a, b] : [b, a];
		const gap = fK(hi.salary - lo.salary);
		if (!isFinite(hi.months)) offerTxt = `${hi.city} pays ${gap} more but never gets there`;
		else if (hi.months > lo.months) offerTxt = `${hi.city} pays ${gap} more but would take ${inWords(hi.months)}`;
		else offerTxt = `${hi.city} pays ${gap} more and also gets there faster, in ${inWords(hi.months)}`;
	}
	const neverTxt = never ? `${never} metro${never === 1 ? '' : 's'} never get${never === 1 ? 's' : ''} there at all` : '';
	if (offerTxt && neverTxt) parts.push([` ${offerTxt}, and ${neverTxt}.`, false]);
	else if (offerTxt) parts.push([` ${offerTxt}.`, false]);
	else if (neverTxt) parts.push([` ${neverTxt[0].toUpperCase() + neverTxt.slice(1)}.`, false]);
	return parts;
}

/** Main message: the two offer cities among all the metros, every one on its typical entry salary in the offers' field. */
export function message(data, offers) {
	const metros = metrosInField(data, offers.A.field);
	const rank = (key) => [...metros].sort((p, q) => q[key] - p[key]).map((c) => c.city);
	const rS = rank('salary');
	const rV = rank('savings');
	const [a, b] = [offers.A.city, offers.B.city].map((city) => metros.find((c) => c.city === city));
	const [hi, lo] = a.salary >= b.salary ? [a, b] : [b, a];
	const salaries = metros.map((c) => c.salary);
	return {
		same: a === b,
		hi: hi.city,
		lo: lo.city,
		hiRank: ord(rS.indexOf(hi.city) + 1),
		payGap: fK(hi.salary - lo.salary),
		keepGap: f$(Math.abs(lo.savings - hi.savings)),
		reversed: hi.savings < lo.savings,
		ranks: [a, b].map((c) => ({ city: c.city, salary: f$(c.salary), sRank: ord(rS.indexOf(c.city) + 1), save: f$(c.savings), vRank: ord(rV.indexOf(c.city) + 1) })),
		total: metros.length,
		rExp: corr(salaries, metros.map((c) => c.expenses)).toFixed(2),
		rSav: corr(salaries, metros.map((c) => c.savings)).toFixed(2)
	};
}

/** Next steps: the headline comparison at the offered salaries. */
export function verdict(data, offers) {
	const A = calc(data, offers.A.city, offers.A.salary);
	const B = calc(data, offers.B.city, offers.B.salary);
	const [hi, lo] = A.salary >= B.salary ? [A, B] : [B, A];
	const keeper = A.savings >= B.savings ? A : B;
	return {
		same: A.c === B.c,
		hi: hi.c.city,
		lo: lo.c.city,
		payGap: f$(hi.salary - lo.salary),
		keepGap: f$(Math.abs(hi.savings - lo.savings)),
		biggerWins: hi === keeper
	};
}
