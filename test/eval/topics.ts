/**
 * Evaluation set: a phrase and a sentence per topic in English and German.
 * A sentence is related to the phrases of its own topic only.
 */
export interface Topic {
  en: [phrase: string, sentence: string];
  de: [phrase: string, sentence: string];
}

const topic = (en: string, enText: string, de: string, deText: string): Topic => ({
  en: [en, enText],
  de: [de, deText],
});

export const TOPICS: Topic[] = [
  topic(
    "climate change",
    "Global warming is melting the glaciers.",
    "Klimawandel",
    "Die Erderwärmung lässt die Gletscher schmelzen.",
  ),
  topic(
    "car",
    "The new automobile drives very fast.",
    "Auto",
    "Der neue Wagen fährt sehr schnell.",
  ),
  topic(
    "solar energy",
    "Photovoltaic panels turn sunlight into electricity.",
    "Solarenergie",
    "Photovoltaikanlagen wandeln Sonnenlicht in Strom um.",
  ),
  topic(
    "data protection",
    "The company stores personal details of its customers.",
    "Datenschutz",
    "Die Firma speichert persönliche Angaben ihrer Kunden.",
  ),
  topic(
    "heart disease",
    "Doctors warn that high blood pressure damages the arteries.",
    "Herzkrankheit",
    "Ärzte warnen, dass Bluthochdruck die Adern schädigt.",
  ),
  topic(
    "housing shortage",
    "There are not enough affordable flats in the cities.",
    "Wohnungsnot",
    "In den Städten fehlen bezahlbare Wohnungen.",
  ),
  topic(
    "artificial intelligence",
    "Neural networks learn to recognize images.",
    "künstliche Intelligenz",
    "Neuronale Netze lernen, Bilder zu erkennen.",
  ),
  topic(
    "football",
    "The team won the match by three goals.",
    "Fußball",
    "Die Mannschaft gewann das Spiel mit drei Toren.",
  ),
  topic(
    "election",
    "Voters will choose a new parliament in May.",
    "Wahl",
    "Im Mai bestimmen die Bürger ein neues Parlament.",
  ),
  topic(
    "inflation",
    "Food prices keep rising month after month.",
    "Inflation",
    "Die Preise für Lebensmittel steigen immer weiter.",
  ),
  topic(
    "layoffs",
    "The firm will cut two thousand jobs next year.",
    "Stellenabbau",
    "Das Unternehmen streicht nächstes Jahr zweitausend Arbeitsplätze.",
  ),
  topic(
    "vaccination",
    "Children receive the injection against measles at school.",
    "Impfung",
    "Kinder bekommen in der Schule die Spritze gegen Masern.",
  ),
  topic(
    "cooking",
    "Let the sauce simmer in the pan for ten minutes.",
    "Kochen",
    "Die Soße zehn Minuten in der Pfanne köcheln lassen.",
  ),
  topic(
    "pets",
    "The dog and the cat sleep on the sofa.",
    "Haustiere",
    "Der Hund und die Katze schlafen auf dem Sofa.",
  ),
  topic(
    "railway",
    "The train was delayed because of a broken signal.",
    "Eisenbahn",
    "Der Zug hatte wegen eines defekten Signals Verspätung.",
  ),
  topic(
    "education",
    "Pupils will have more maths lessons from autumn.",
    "Bildung",
    "Schüler erhalten ab Herbst mehr Mathematikunterricht.",
  ),
  topic(
    "war",
    "Soldiers crossed the border and shelled the town.",
    "Krieg",
    "Soldaten überquerten die Grenze und beschossen den Ort.",
  ),
  topic(
    "music",
    "The orchestra is rehearsing a symphony for the concert.",
    "Musik",
    "Das Orchester probt eine Sinfonie für das Konzert.",
  ),
  topic(
    "taxes",
    "The finance minister wants higher levies on income.",
    "Steuern",
    "Der Finanzminister will höhere Abgaben auf Einkommen.",
  ),
  topic(
    "space travel",
    "The rocket carried astronauts to the orbital station.",
    "Raumfahrt",
    "Die Rakete brachte Astronauten zur Station im Orbit.",
  ),
  topic(
    "agriculture",
    "Farmers are harvesting wheat on their fields.",
    "Landwirtschaft",
    "Die Bauern ernten den Weizen auf ihren Feldern.",
  ),
  topic(
    "cybercrime",
    "Hackers encrypted the servers and demanded a ransom.",
    "Internetkriminalität",
    "Hacker verschlüsselten die Server und forderten Lösegeld.",
  ),
  topic(
    "tourism",
    "Many holidaymakers book a hotel by the sea.",
    "Tourismus",
    "Viele Urlauber buchen ein Hotel am Meer.",
  ),
  topic(
    "court ruling",
    "The judges decided that the ban was unlawful.",
    "Gerichtsurteil",
    "Die Richter entschieden, dass das Verbot rechtswidrig war.",
  ),
];
