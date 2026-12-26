// Translate familiar short catalog clues before search tokenization strips
// Devanagari vowel marks. Preserve other words, including original film titles.
const phrases = [
  ["हैरी पॉटर", "Harry Potter"], ["हैरी पोटर", "Harry Potter"], ["इंसेप्शन", "Inception"],
  ["एक लड़का जादू के स्कूल जाता है", "A boy goes to a school of magic"],
  ["जानलेवा खेलों वाली कोरियाई सीरीज़", "A Korean series with deadly games"],
  ["पढ़ाई के लिए बिना बोल का संगीत", "Instrumental music for studying"],
  ["जादू का स्कूल", "school of magic"], ["जादू के स्कूल", "school of magic"],
  ["जानलेवा खेलों", "deadly games"], ["जानलेवा खेल", "deadly games"],
  ["समय यात्रा", "time travel"], ["विज्ञान कथा", "science fiction"], ["बॉलीवुड", "Indian"],
  ["भारतीय", "Indian"], ["भारत", "India"], ["हिंदी", "Hindi"], ["हिन्दी", "Hindi"],
  ["कोरियाई", "Korean"], ["फ़िल्में", "films"], ["फिल्में", "films"], ["फ़िल्म", "film"], ["फिल्म", "film"],
  ["सीरीज़", "series"], ["सीरीज", "series"], ["गाने", "songs"], ["संगीत", "music"],
  ["रोमांटिक", "romance"], ["एक्शन", "action"], ["कॉमेडी", "comedy"], ["डरावनी", "horror"],
  ["नई", "new"], ["नया", "new"], ["बच्चों के लिए", "for children"],
  ["बैंक लूटने", "bank robbery"], ["बैंक डकैती", "bank robbery"], ["बैंक", "bank"],
  ["लाल सूट", "red jumpsuits"], ["लाल कपड़े", "red clothes"], ["मास्क", "masks"], ["नकाब", "masks"],
  ["प्रोफेसर", "professor"], ["अंतरिक्ष यात्री", "astronauts"], ["अंतरिक्ष", "space"],
  ["सपने", "dreams"], ["दिमाग", "mind"], ["जेल", "prison"], ["सुरंग", "tunnel"], ["भागने", "escape"],
].map(([from,to])=>[from.normalize("NFC"),to]);

export function hindiDiscoveryQuery(input:string) {
  let result = " " + input.normalize("NFC").replace(/\s+/gu," ").trim() + " ";
  for (const [from, to] of phrases) result = result.replaceAll(" " + from + " ", " " + to + " ");
  return result.trim();
}
