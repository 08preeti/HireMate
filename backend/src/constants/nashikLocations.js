const OTHER_CITIES =
  /\b(mumbai|pune|nagpur|thane|delhi|bangalore|bengaluru|aurangabad|sambhajinagar|kolhapur|solapur|satara|jalgaon|ahmednagar|ahilyanagar|dhule|surat|hyderabad|chennai|kolkata|navi mumbai|kalyan|dombivli|pimpri|chinchwad)\b/i;

export const NASHIK_LANDMARKS = [
  {
    label: "Nashik City Centre Mall, Lawate Nagar, Untwadi Road, Nashik",
    short: "City Centre Mall (CCM)",
    lat: 19.99056,
    lng: 73.76143,
    aliases: [
      "ccm",
      "ccm nashik",
      "ccm nasik",
      "city centre mall",
      "city center mall",
      "city centre mall nashik",
    ],
  },
  {
    label: "ABB Circle, Mahatma Nagar, Trimbak Road, Nashik",
    short: "ABB Circle",
    lat: 19.9868,
    lng: 73.7533,
    aliases: [
      "abb circle",
      "abb circle nashik",
      "abb circle nasik",
      "abb chowk",
      "abb circle mahatma nagar",
    ],
  },
  {
    label: "Sambhaji Chowk, Untwadi Road, Nashik",
    short: "Sambhaji Chowk",
    lat: 19.9896,
    lng: 73.7654,
    aliases: [
      "sambhaji chowk",
      "sambhaji chowk untwadi",
      "sambhaji chowk nashik",
      "murli apartment",
      "murli apartment sambhaji chowk",
      "murli apartment untwadi",
    ],
  },
  {
    label: "Untwadi Road, Untwadi, Nashik",
    short: "Untwadi Road",
    lat: 19.98864,
    lng: 73.75267,
    aliases: [
      "untwadi",
      "untwadi rd",
      "untwadi road",
      "untwadi nashik",
      "untwadi rd nashik",
    ],
  },
  {
    label: "Patrakar Colony, Parijat Nagar, Nashik",
    short: "Patrakar Colony",
    lat: 19.995,
    lng: 73.755,
    aliases: [
      "patrakar colony",
      "patrakar colony parijat nagar",
      "patrakar nagar",
      "patrakar colony nashik",
    ],
  },
  {
    label: "Parijat Nagar, Mahatma Nagar Road, Nashik",
    short: "Parijat Nagar",
    lat: 20.00549,
    lng: 73.75646,
    aliases: ["parijat nagar", "parijat nagar nashik", "parijat nagar nasik"],
  },
  {
    label: "Lotus Multi Speciality Hospital, Gangapur Road, Nashik",
    short: "Lotus Hospital",
    lat: 19.9984,
    lng: 73.7692,
    aliases: [
      "lotus hospital",
      "lotus hospital nashik",
      "lotus hospital nasik",
      "lotus multispeciality hospital",
    ],
  },
  {
    label: "Gangapur Road, Nashik",
    short: "Gangapur Road",
    lat: 20.00978,
    lng: 73.76545,
    aliases: [
      "gangapur rd",
      "gangapur road",
      "gangapur rd nashik",
      "gangapur rd, nashik",
      "gangapur road nashik",
    ],
  },
  {
    label: "College Road, KTHM / BYK, Nashik",
    short: "College Road",
    lat: 20.00657,
    lng: 73.76086,
    aliases: [
      "college road",
      "college rd",
      "college road nashik",
      "college rd nashik",
    ],
  },
  {
    label: "Mahatma Nagar, Nashik",
    short: "Mahatma Nagar",
    lat: 19.99602,
    lng: 73.75325,
    aliases: [
      "mahatma nagar",
      "mahatma nagar nashik",
      "mahatma nagar water tank",
    ],
  },
  {
    label: "Central Bus Stand (CBS), Shalimar, Nashik",
    short: "CBS Nashik",
    lat: 19.9975,
    lng: 73.7898,
    aliases: [
      "cbs",
      "cbs nashik",
      "cbs nasik",
      "central bus stand",
      "cbs stand",
    ],
  },
  {
    label: "Jehan Circle, Gangapur Road, Nashik",
    short: "Jehan Circle",
    lat: 20.009,
    lng: 73.7621,
    aliases: [
      "jehan circle",
      "jahan circle",
      "jehan circle gangapur road",
      "jehan circle nashik",
    ],
  },
  {
    label: "Canada Corner, Sharanpur Road, Nashik",
    short: "Canada Corner",
    lat: 20.00251,
    lng: 73.76968,
    aliases: [
      "canada corner",
      "canada corner nashik",
      "canada corner sharanpur road",
    ],
  },
  {
    label: "Dwarka Circle, Pune-Nashik Highway, Nashik",
    short: "Dwarka Circle",
    lat: 19.99427,
    lng: 73.79705,
    aliases: [
      "dwarka",
      "dwarka circle",
      "dwarka chowk",
      "dwarka circle nashik",
    ],
  },
  {
    label: "Mumbai Naka, Shivaji Road, Nashik",
    short: "Mumbai Naka",
    lat: 19.98708,
    lng: 73.78399,
    aliases: ["mumbai naka", "mumbai naka nashik", "mumbai naka circle"],
  },
  {
    label: "Ashoka Marg, Nashik",
    short: "Ashoka Marg",
    lat: 19.97439,
    lng: 73.79125,
    aliases: ["ashoka marg", "ashoka marg nashik", "ashoka school marg"],
  },
  {
    label: "Satpur MIDC, Trimbak Road, Nashik",
    short: "Satpur MIDC",
    lat: 20.00448,
    lng: 73.73754,
    aliases: [
      "satpur",
      "satpur midc",
      "satpur nashik",
      "satpur industrial area",
    ],
  },
  {
    label: "Ambad MIDC, Nashik",
    short: "Ambad MIDC",
    lat: 19.94,
    lng: 73.738,
    aliases: ["ambad", "ambad midc", "ambad industrial area", "ambad nashik"],
  },
  {
    label: "Trimurti Chowk, CIDCO, Nashik",
    short: "Trimurti Chowk",
    lat: 19.962,
    lng: 73.752,
    aliases: [
      "trimurti chowk",
      "trimurti chowk cidco",
      "trimurti chowk nashik",
    ],
  },
  {
    label: "CIDCO, Nashik",
    short: "CIDCO",
    lat: 19.96819,
    lng: 73.75987,
    aliases: ["cidco", "cidco nashik", "cidco new nashik"],
  },
  {
    label: "Indira Nagar, Nashik",
    short: "Indira Nagar",
    lat: 19.97347,
    lng: 73.78122,
    aliases: [
      "indira nagar",
      "indiranagar",
      "indira nagar nashik",
      "indira nagar jogging track",
    ],
  },
  {
    label: "Govind Nagar, Nashik",
    short: "Govind Nagar",
    lat: 19.98334,
    lng: 73.77931,
    aliases: ["govind nagar", "govind nagar nashik"],
  },
  {
    label: "Panchavati, Ramkund, Nashik",
    short: "Panchavati",
    lat: 20.00668,
    lng: 73.79357,
    aliases: ["panchavati", "ramkund", "panchavati nashik", "kalaram mandir"],
  },
  {
    label: "Nashik Road Railway Station, Nashik",
    short: "Nashik Road",
    lat: 19.94806,
    lng: 73.84208,
    aliases: [
      "nashik road",
      "nasik road",
      "nashik road station",
      "nashik road railway station",
    ],
  },
  {
    label: "Pathardi Phata, Mumbai-Agra Highway, Nashik",
    short: "Pathardi Phata",
    lat: 19.95665,
    lng: 73.75811,
    aliases: ["pathardi phata", "pathardi", "pathardi phata nashik"],
  },
  {
    label: "Rane Nagar, CIDCO, Nashik",
    short: "Rane Nagar",
    lat: 19.965,
    lng: 73.76822,
    aliases: ["rane nagar", "rane nagar nashik"],
  },
  {
    label: "Mhasrul, Dindori Road, Nashik",
    short: "Mhasrul",
    lat: 20.04634,
    lng: 73.80495,
    aliases: ["mhasrul", "mhasrul nashik"],
  },
  {
    label: "Upnagar, Nashik-Pune Road, Nashik",
    short: "Upnagar",
    lat: 19.97258,
    lng: 73.82186,
    aliases: ["upnagar", "upnagar nashik"],
  },
  {
    label: "Tidke Colony, Trimbak Road, Nashik",
    short: "Tidke Colony",
    lat: 19.988,
    lng: 73.771,
    aliases: ["tidke colony", "tidke colony nashik"],
  },
  {
    label: "Bytco Point, Nashik Road, Nashik",
    short: "Bytco Point",
    lat: 19.95409,
    lng: 73.83771,
    aliases: ["bytco", "bytco point", "bytco hospital", "bytco circle"],
  },
];

export function matchLocalNashikPlaces(query) {
  if (!query || typeof query !== "string") return [];
  if (OTHER_CITIES.test(query)) return [];

  const clean = query
    .toLowerCase()
    .replace(/[,\.-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const results = [];

  for (const place of NASHIK_LANDMARKS) {
    let matched = false;
    let score = 0;

    for (const alias of place.aliases) {
      if (clean === alias) {
        matched = true;
        score = 100;
        break;
      }
      if (clean.includes(alias)) {
        matched = true;
        score = Math.max(score, 80);
      }
      if (alias.includes(clean) && clean.length >= 3) {
        matched = true;
        score = Math.max(score, 60);
      }
    }

    if (matched) {
      let displayLabel = place.label;
      const commaParts = query
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (commaParts.length > 1) {
        const prefix = commaParts[0];
        if (!place.label.toLowerCase().includes(prefix.toLowerCase())) {
          displayLabel = `${prefix}, ${place.label}`;
        }
      }

      results.push({
        label: displayLabel,
        short: place.short,
        lat: place.lat,
        lng: place.lng,
        city: "Nashik",
        state: "Maharashtra",
        score,
      });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.map(({ label, short, lat, lng, city, state }) => ({
    label,
    short,
    lat,
    lng,
    city,
    state,
  }));
}
