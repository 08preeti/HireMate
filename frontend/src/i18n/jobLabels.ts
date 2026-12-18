import type { Language } from "@/types";

// Translate only HireMate's known, predefined trade and category labels. Custom job titles
// and user-written skills are intentionally returned unchanged.
const LABELS: Record<string, readonly [string, string, string]> = {
  "driver": ["Driver", "ड्राइवर", "चालक"],
  "concrete worker": ["Concrete Worker", "कंक्रीट कामगार", "काँक्रीट कामगार"],
  "cab driver": ["Cab Driver", "कैब चालक", "कॅब चालक"],
  "car driver": ["Car Driver", "कार चालक", "कार चालक"],
  "truck driver": ["Truck Driver", "ट्रक चालक", "ट्रक चालक"],
  "auto rickshaw driver": ["Auto Rickshaw Driver", "ऑटो रिक्शा चालक", "ऑटो रिक्षा चालक"],
  "tempo / pickup driver": ["Tempo / Pickup Driver", "टेम्पो / पिकअप चालक", "टेम्पो / पिकअप चालक"],
  "bus driver": ["Bus Driver", "बस चालक", "बस चालक"],
  "tractor driver": ["Tractor Driver", "ट्रैक्टर चालक", "ट्रॅक्टर चालक"],
  "forklift operator": ["Forklift Operator", "फोर्कलिफ्ट ऑपरेटर", "फोर्कलिफ्ट ऑपरेटर"],
  "bike delivery rider": ["Bike Delivery Rider", "बाइक डिलीवरी राइडर", "बाईक डिलिव्हरी रायडर"],
  "courier delivery boy": ["Courier Delivery Boy", "कूरियर डिलीवरी कर्मचारी", "कुरिअर डिलिव्हरी कर्मचारी"],
  "electrician": ["Electrician", "इलेक्ट्रीशियन", "इलेक्ट्रिशियन"],
  "plumber": ["Plumber", "प्लंबर", "प्लंबर"],
  "cook": ["Cook", "रसोइया", "स्वयंपाकी"],
  "carpenter": ["Carpenter", "बढ़ई", "सुतार"],
  "painter": ["Painter", "पेंटर", "रंगारी"],
  "cleaner": ["Cleaner", "सफाई कर्मचारी", "स्वच्छता कर्मचारी"],
  "security guard": ["Security Guard", "सुरक्षा गार्ड", "सुरक्षा रक्षक"],
  "gardener": ["Gardener", "माली", "माळी"],
  "delivery boy": ["Delivery Boy", "डिलीवरी कर्मचारी", "डिलिव्हरी कर्मचारी"],
  "mechanic": ["Mechanic", "मैकेनिक", "मेकॅनिक"],
  "mason": ["Mason", "राजमिस्त्री", "गवंडी"],
  "house maid": ["House Maid", "घरेलू सहायिका", "घरकाम करणारी"],
  "waiter": ["Waiter", "वेटर", "वेटर"],
  "helper": ["Helper", "सहायक", "मदतनीस"],
  "welder": ["Welder", "वेल्डर", "वेल्डर"],
  "construction helper": ["Construction Helper", "निर्माण सहायक", "बांधकाम मदतनीस"],
  "mason / rajmistri": ["Mason / Rajmistri", "राजमिस्त्री", "गवंडी"],
  "bar bender / steel fixer": ["Bar Bender / Steel Fixer", "सरिया बांधने वाला / स्टील फिक्सर", "लोखंडी सळई बांधणारा / स्टील फिक्सर"],
  "shuttering carpenter": ["Shuttering Carpenter", "शटरिंग बढ़ई", "शटरिंग सुतार"],
  "shuttering carpentor": ["Shuttering Carpenter", "शटरिंग बढ़ई", "शटरिंग सुतार"],
  "kitchen helper": ["Kitchen Helper", "रसोई सहायक", "स्वयंपाकघर मदतनीस"],
  "chef / head cook": ["Chef / Head Cook", "शेफ / मुख्य रसोइया", "शेफ / मुख्य स्वयंपाकी"],
  "tandoor / roti maker": ["Tandoor / Roti Maker", "तंदूर / रोटी बनाने वाला", "तंदूर / पोळी बनवणारा"],
  "chai / tea maker": ["Chai / Tea Maker", "चाय बनाने वाला", "चहा बनवणारा"],
  "cashier": ["Cashier", "कैशियर", "कॅशियर"],
};

const CATEGORIES: Record<string, readonly [string, string, string]> = {
  ...LABELS,
  "security-guard": ["Security Guard", "सुरक्षा गार्ड", "सुरक्षा रक्षक"],
  "housekeeping": ["Housekeeping", "हाउसकीपिंग / सफाई", "हाउसकीपिंग / स्वच्छता"],
  "delivery": ["Delivery", "डिलीवरी", "डिलिव्हरी"],
  "construction": ["Construction", "निर्माण कामगार", "बांधकाम कामगार"],
  "electrical & welding": ["Electrical & Welding", "बिजली और वेल्डिंग", "इलेक्ट्रिकल आणि वेल्डिंग"],
  "driving & delivery": ["Driving & Delivery", "ड्राइविंग और डिलीवरी", "ड्रायव्हिंग आणि डिलिव्हरी"],
  "plumbing": ["Plumbing", "प्लंबिंग", "प्लंबिंग"],
  "cleaning & housekeeping": ["Cleaning & Housekeeping", "सफाई और घरेलू सेवाएं", "स्वच्छता आणि घरगुती सेवा"],
  "food & hospitality": ["Food & Hospitality", "खानपान और आतिथ्य", "खाद्यपदार्थ आणि आदरातिथ्य"],
  "security": ["Security", "सुरक्षा", "सुरक्षा"],
  "construction & repair": ["Construction & Repair", "निर्माण और मरम्मत", "बांधकाम आणि दुरुस्ती"],
  "gardening": ["Gardening", "बागवानी", "बागकाम"],
  "other": ["Other", "अन्य", "इतर"],
  "site supervisor": ["Site Supervisor", "साइट सुपरवाइज़र", "साइट सुपरवायझर"],
  "scaffolder": ["Scaffolder", "मचान / स्कैफोल्डिंग कामगार", "मचान / स्कॅफोल्डिंग कामगार"],
  "road construction worker": ["Road construction worker", "सड़क निर्माण कामगार", "रस्ते बांधकाम कामगार"],
  "demolition worker": ["Demolition worker", "तोड़फोड़ कामगार", "पाडकाम कामगार"],
  "stone cutter": ["Stone cutter", "पत्थर तराशने वाला", "दगड कापणारा"],
  "paver block worker": ["Paver Block Worker", "पेवर ब्लॉक कामगार", "पेव्हर ब्लॉक कामगार"],
  "borewell / well digger": ["Borewell / Well Digger", "बोरवेल / कुआं खोदने वाला", "बोअरवेल / विहीर खोदणारा"],
  "jcb / crane operator": ["JCB / Crane Operator", "जेसीबी / क्रेन ऑपरेटर", "जेसीबी / क्रेन ऑपरेटर"],
  "waterproofing worker": ["Waterproofing Worker", "वॉटरप्रूफिंग कामगार", "वॉटरप्रूफिंग कामगार"],
  "glass & aluminium fitter": ["Glass & Aluminium fitter", "कांच और एल्युमिनियम फिटर", "काच आणि अ‍ॅल्युमिनियम फिटर"],
  "tile / marble fitter": ["Tile / Marble fitter", "टाइल / मार्बल फिटर", "टाइल / मार्बल फिटर"],
  "plasterer": ["Plasterer", "प्लास्टर कामगार", "प्लास्टर कामगार"],
  "false ceiling worker": ["False Ceiling Worker", "फॉल्स सीलिंग कामगार", "फॉल्स सीलिंग कामगार"],
  "door & window fitter": ["Door & Window Fitter", "दरवाज़ा और खिड़की फिटर", "दरवाजा आणि खिडकी फिटर"],
  "wallpaper installer": ["Wallpaper Installer", "वॉलपेपर लगाने वाला", "वॉलपेपर बसवणारा"],
  "wallpaper insataller": ["Wallpaper Installer", "वॉलपेपर लगाने वाला", "वॉलपेपर बसवणारा"],
  "modular kitchen installer": ["Modular Kitchen Installer", "मॉड्यूलर किचन फिटर", "मॉड्युलर किचन फिटर"],
  "furniture assembler": ["Furniture Assembler", "फर्नीचर जोड़ने वाला", "फर्निचर जोडणारा"],
  "sofa repairer": ["Sofa Repairer", "सोफा मरम्मत करने वाला", "सोफा दुरुस्ती कामगार"],
  "upholstery worker": ["Upholstery Worker", "गद्दी / अपहोल्स्ट्री कामगार", "गादी / अपहोल्स्ट्री कामगार"],
  "floor polisher": ["Floor Polisher", "फर्श पॉलिश करने वाला", "फरशी पॉलिश करणारा"],
  "wooden flooring installer": ["Wooden Flooring Installer", "वुडन फ्लोरिंग फिटर", "वुडन फ्लोरिंग फिटर"],
  "curtain installer": ["Curtain Installer", "पर्दे लगाने वाला", "पडदे बसवणारा"],
  "decorator": ["Decorator", "सजावट कामगार (डेकोरेटर)", "सजावट कामगार (डेकोरेटर)"],
  "fire alarm technician": ["Fire Alarm Technician", "फायर अलार्म तकनीशियन", "फायर अलार्म तंत्रज्ञ"],
  "solar panel installer": ["Solar Panel Installer", "सोलर पैनल लगाने वाला", "सोलर पॅनेल बसवणारा"],
  "solar panel insataller": ["Solar Panel Installer", "सोलर पैनल लगाने वाला", "सोलर पॅनेल बसवणारा"],
  "inverter / battery technician": ["Inverter / Battery Technician", "इन्वर्टर / बैटरी तकनीशियन", "इन्व्हर्टर / बॅटरी तंत्रज्ञ"],
  "computer / laptop technician": ["Computer / Laptop Technician", "कंप्यूटर / लैपटॉप तकनीशियन", "संगणक / लॅपटॉप तंत्रज्ञ"],
  "wireman": ["Wireman", "वायरमैन", "वायरमन"],
  "cctv installer": ["CCTV Installer", "सीसीटीवी लगाने वाला", "सीसीटीव्ही बसवणारा"],
  "generator mechanic": ["Generator Mechanic", "जनरेटर मैकेनिक", "जनरेटर मेकॅनिक"],
  "ro / water purifier technician": ["RO / Water Purifier Technician", "आरओ / वाटर प्यूरीफायर तकनीशियन", "आरओ / वॉटर प्युरिफायर तंत्रज्ञ"],
  "ac technician": ["AC Technician", "एसी तकनीशियन", "एसी तंत्रज्ञ"],
  "mobile repair technician": ["Mobile Repair Technician", "मोबाइल मरम्मत तकनीशियन", "मोबाईल दुरुस्ती तंत्रज्ञ"],
  "lift technician": ["Lift Technician", "लिफ्ट तकनीशियन", "लिफ्ट तंत्रज्ञ"],
  "fridge / washing machine technician": ["Fridge / Washing Machine Technician", "फ्रिज / वाशिंग मशीन तकनीशियन", "फ्रिज / वॉशिंग मशीन तंत्रज्ञ"],
  "tv / appliance repair": ["TV / Appliance Repair", "टीवी / उपकरण मरम्मत", "टीव्ही / उपकरणे दुरुस्ती"],
  "lineman / cable puller": ["Lineman / Cable Puller", "लाइनमैन / केबल खींचने वाला", "लाइनमन / केबल ओढणारा"],
  "machine operator": ["Machine Operator", "मशीन ऑपरेटर", "मशीन ऑपरेटर"],
  "tyre / puncture repair": ["Tyre / Puncture repair", "टायर / पंक्चर मरम्मत", "टायर / पंक्चर दुरुस्ती"],
  "fabricator": ["Fabricator", "फैब्रिकेटर", "फॅब्रिकेटर"],
  "car denter / painter": ["Car Denter / Painter", "कार डेंटर / पेंटर", "कार डेंटर / पेंटर"],
  "sanitary fitter": ["Sanitary Fitter", "सैनिटरी फिटर", "सॅनिटरी फिटर"],
  "lathe / turner": ["Lathe / Turner", "लेथ / टर्नर", "लेथ / टर्नर"],
  "bike mechanic": ["Bike Mechanic", "बाइक मैकेनिक", "बाईक मेकॅनिक"],
  "pump / motor mechanic": ["Pump / Motor Mechanic", "पंप / मोटर मैकेनिक", "पंप / मोटर मेकॅनिक"],
  "car mechanic": ["Car Mechanic", "कार मैकेनिक", "कार मेकॅनिक"],
  "truck mechanic": ["Truck Mechanic", "ट्रक मैकेनिक", "ट्रक मेकॅनिक"],
  "networking cable technician": ["Networking Cable Technician", "नेटवर्किंग केबल तकनीशियन", "नेटवर्किंग केबल तंत्रज्ञ"],
  "home automation technician": ["Home Automation Technician", "होम ऑटोमेशन तकनीशियन", "होम ऑटोमेशन तंत्रज्ञ"],
  "street light technician": ["Street Light Technician", "स्ट्रीट लाइट तकनीशियन", "स्ट्रीट लाईट तंत्रज्ञ"],
  "ev charger installer": ["EV Charger Installer", "ईवी चार्जर लगाने वाला", "ईव्ही चार्जर बसवणारा"],
  "gas pipeline technician": ["Gas Pipeline Technician", "गैस पाइपलाइन तकनीशियन", "गॅस पाइपलाइन तंत्रज्ञ"],
  "water tank cleaner": ["Water Tank Cleaner", "पानी की टंकी सफाई कर्मचारी", "पाण्याची टाकी स्वच्छता कामगार"],
  "drainage cleaner": ["Drainage Cleaner", "नाली सफाई कर्मचारी", "गटार / ड्रेनेज स्वच्छता कामगार"],
  "septic tank cleaner": ["Septic Tank Cleaner", "सेप्टिक टैंक सफाई कर्मचारी", "सेप्टिक टँक स्वच्छता कामगार"],
  "water treatment plant operator": ["Water Treatment Plant Operator", "जल शोधन संयंत्र ऑपरेटर", "जल शुद्धीकरण प्रकल्प ऑपरेटर"],
  "worker": ["Worker", "कामगार", "कामगार"],
  "general": ["General", "सामान्य", "सामान्य"],
  "driving": ["Driving", "ड्राइविंग", "ड्रायव्हिंग"],
  "polisher": ["Polisher", "पॉलिशर", "पॉलिशर"],
  "painting & carpentry": ["Painting & Carpentry", "पेंटिंग और बढ़ईगीरी", "पेंटिंग आणि सुतारकाम"],
  "labour": ["Labour", "मजदूर", "मजूर"],
  "labor": ["Labor", "मजदूर", "मजूर"],
};

const GROUPS: Record<string, readonly [string, string, string]> = {
  "construction & civil": ["Construction & Civil", "निर्माण और सिविल", "बांधकाम आणि सिव्हिल"],
  "interior & finishing": ["Interior & Finishing", "इंटीरियर और फिनिशिंग", "इंटिरियर आणि फिनिशिंग"],
  "electrical & installation": ["Electrical & Installation", "इलेक्ट्रिकल और इंस्टॉलेशन", "इलेक्ट्रिकल आणि इन्स्टॉलेशन"],
  "plumbing & water": ["Plumbing & Water", "प्लंबिंग और पानी", "प्लंबिंग आणि पाणी"],
  "appliance & device repair": ["Appliance & Device Repair", "उपकरण मरम्मत", "उपकरणे दुरुस्ती"],
  "vehicle repair": ["Vehicle Repair", "वाहन मरम्मत", "वाहन दुरुस्ती"],
  "welding & machines": ["Welding & Machines", "वेल्डिंग और मशीनें", "वेल्डिंग आणि मशीन्स"],
  "driving & delivery": ["Driving & Delivery", "ड्राइविंग और डिलीवरी", "ड्रायव्हिंग आणि डिलिव्हरी"],
  "security & housekeeping": ["Security & Housekeeping", "सुरक्षा और हाउसकीपिंग", "सुरक्षा आणि स्वच्छता"],
  "general helpers": ["General Helpers", "सामान्य सहायक", "सामान्य मदतनीस"],
  "other": ["Other", "अन्य", "इतर"],
};

const pick = (entry: readonly [string, string, string] | undefined, language: Language, fallback: string) =>
  entry ? entry[language === "hi" ? 1 : language === "mr" ? 2 : 0] : fallback;

export function localizedTradeLabel(value: string, language: Language): string {
  const trimmed = value.trim();
  if (!trimmed) return value;
  const direct = CATEGORIES[trimmed.toLowerCase()];
  if (direct) return pick(direct, language, value);

  // Translate common "<trade> required" / "<trade> needed" titles created by shortcuts & employers.
  const reqMatch = trimmed.match(/^(.+?)\s+(required|needed)$/i);
  if (reqMatch && language !== "en") {
    const tradeEntry = CATEGORIES[reqMatch[1].trim().toLowerCase()];
    if (tradeEntry) {
      const localizedTrade = pick(tradeEntry, language, reqMatch[1].trim());
      return language === "hi"
        ? `${localizedTrade} की आवश्यकता`
        : `${localizedTrade} हवा आहे`;
    }
  }
  return value;
}

export function localizedSkillText(value: string | undefined, language: Language): string {
  if (!value) return "";
  return value
    .split(/([,،;、])/)
    .map((part) => (/^[,،;、]$/.test(part) ? part : localizedTradeLabel(part.trim(), language)))
    .join("");
}

export function localizedCategory(value: string, language: Language): string {
  return pick(CATEGORIES[value.trim().toLowerCase()], language, value);
}

export function localizedCategoryGroup(value: string, language: Language): string {
  return pick(GROUPS[value.trim().toLowerCase()], language, value);
}
