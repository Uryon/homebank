package com.homebank.service;

import java.util.HashMap;
import java.util.Map;

/**
 * Detection de doublons d'un import, par COMPTAGE des occurrences de
 * chaque cle (date+montant+tiers canonique, insensible a la casse, voir
 * CleDoublon) : la n-ieme ligne du fichier portant une cle donnee est un
 * doublon seulement si cette cle existait deja au moins n fois sur le
 * compte avant l'import. Deux operations reellement identiques d'un meme
 * releve (ex : deux cafes au meme prix le meme jour) sont ainsi toutes
 * deux importees, alors qu'un simple test "cle deja vue" ecartait la
 * seconde comme doublon ; reimporter le meme releve n'importe toujours
 * rien, et un releve qui chevauche le precedent n'importe que les
 * occurrences manquantes.
 */
final class CompteurDoublons {
    /** Ce que represente une ligne du fichier par rapport a l'existant. */
    enum Occurrence { NOUVELLE, EXISTANTE, SUPPRIMEE }

    private final Map<CleDoublon, Integer> existing = new HashMap<>();
    private final Map<CleDoublon, Integer> deleted = new HashMap<>();
    private final Map<CleDoublon, Integer> seenInFile = new HashMap<>();
    private final Map<CleLigneImportee, Integer> importedLines = new HashMap<>();
    private final Map<CleLigneImportee, Integer> linesSeenInFile = new HashMap<>();

    void addExisting(CleDoublon key) {
        existing.merge(key, 1, Integer::sum);
    }

    void addDeleted(CleDoublon key) {
        deleted.merge(key, 1, Integer::sum);
    }

    /**
     * Enregistre une occurrence de la cle dans le fichier. Les premieres
     * occurrences correspondent aux transactions encore en base, les
     * suivantes aux transactions supprimees, les autres sont nouvelles.
     */
    Occurrence classify(CleDoublon key) {
        int occurrenceInFile = seenInFile.merge(key, 1, Integer::sum);
        int existingCount = existing.getOrDefault(key, 0);
        if (occurrenceInFile <= existingCount) return Occurrence.EXISTANTE;
        if (occurrenceInFile <= existingCount + deleted.getOrDefault(key, 0)) return Occurrence.SUPPRIMEE;
        return Occurrence.NOUVELLE;
    }

    void addImportedLine(CleLigneImportee key) {
        if (key != null) importedLines.merge(key, 1, Integer::sum);
    }

    /**
     * Vrai si cette occurrence de la ligne figure deja au registre des
     * lignes importees, avec le meme comptage que classify : deux
     * operations identiques d'un meme releve, dont une seule deja
     * importee, laissent passer la seconde.
     */
    boolean alreadyImported(CleLigneImportee key) {
        if (key == null) return false;
        int occurrenceInFile = linesSeenInFile.merge(key, 1, Integer::sum);
        return occurrenceInFile <= importedLines.getOrDefault(key, 0);
    }

    /** Occurrences deja vues dans le fichier, pour y revenir si un lot est annule. */
    record Instantane(Map<CleDoublon, Integer> seenInFile, Map<CleLigneImportee, Integer> linesSeenInFile) {}

    Instantane snapshot() {
        return new Instantane(new HashMap<>(seenInFile), new HashMap<>(linesSeenInFile));
    }

    void restore(Instantane snapshot) {
        seenInFile.clear();
        seenInFile.putAll(snapshot.seenInFile());
        linesSeenInFile.clear();
        linesSeenInFile.putAll(snapshot.linesSeenInFile());
    }
}
