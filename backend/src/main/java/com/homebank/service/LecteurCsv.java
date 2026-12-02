package com.homebank.service;

import java.math.BigDecimal;
import java.text.Normalizer;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import java.util.stream.IntStream;

/**
 * Lecture d'un releve CSV en operations (voir OperationLue), sans rien
 * enregistrer : separateur, ligne d'en-tete, colonnes reconnues par leur nom,
 * champs entre guillemets. L'enregistrement est fait par ServiceImport.
 */
final class LecteurCsv {

    /** Colonne Debit/Credit sans montant, ecrite par certaines banques avec un simple tiret. */
    private static final Pattern NO_AMOUNT_PLACEHOLDER = Pattern.compile("[-\\u2013\\u2014]?");

    // Mots recherches dans les en-tetes CSV normalises, par ordre de priorite (voir layoutFromHeader).
    private static final List<String> PAYEE_HEADERS =
            List.of("payee", "tiers", "beneficiaire", "libelle", "label", "intitule", "description");
    private static final List<String> MEMO_HEADERS = List.of("memo", "comment", "note", "detail");
    private static final List<String> CATEGORY_HEADERS = List.of("categorie", "category");
    private static final List<String> AMOUNT_HEADERS = List.of("montant", "amount");
    private static final List<String> DEBIT_HEADERS = List.of("debit");
    private static final List<String> CREDIT_HEADERS = List.of("credit");

    /** Colonne de date d'un en-tete normalise : "date op", "booking date"... mais pas "update". */
    private static final Pattern DATE_WORD = Pattern.compile("\\bdate");

    /** Separateurs reconnus, par ordre de preference (voir detectSeparator). */
    private static final List<Character> SEPARATORS = List.of(';', '\t', ',');

    /** Date, libelle et montant : le minimum d'une ligne d'en-tete ou d'operation. */
    private static final int MIN_COLUMNS = 3;

    /**
     * Positions des colonnes utiles dans un CSV, deduites de sa ligne
     * d'en-tete (voir detectLayout ci-dessous). -1 pour une colonne absente
     * de ce format (ex : pas de memo/categorie separes dans un export
     * bancaire brut). Le montant vient soit d'une colonne unique (amountIdx),
     * soit de deux colonnes Debit/Credit (debitIdx, creditIdx).
     */
    private record CsvLayout(int dateIdx, int payeeIdx, int memoIdx, int amountIdx, int categoryIdx,
                             int debitIdx, int creditIdx) {

        /** Repli si aucune ligne d'en-tete n'est reconnue : format HomeBank classique, positions fixes. */
        static final CsvLayout HOMEBANK_DEFAULT = new CsvLayout(0, 3, 4, 5, 6, -1, -1);

        /** Export bancaire brut (une seule colonne "Libelle" texte + un montant) : pas de memo/categorie separes. */
        static final CsvLayout BANK_STATEMENT = new CsvLayout(0, 1, -1, 2, -1, -1, -1);

        boolean hasDebitCreditColumns() {
            return debitIdx >= 0;
        }

        /** Une colonne finale vide peut manquer : seule la premiere colonne de montant est exigee. */
        int minRequiredFields() {
            int firstAmountIdx = hasDebitCreditColumns() ? Math.min(debitIdx, creditIdx) : amountIdx;
            return Math.max(dateIdx, firstAmountIdx) + 1;
        }
    }

    /**
     * Operations d'un fichier CSV deja decode en lignes. Reconnait deux formats :
     * - le format HomeBank : date;paymode;info;payee;memo;amount;category;tags
     *   (colonnes paymode, info et tags ignorees) ;
     * - un export bancaire brut (ex : "Date;Libelle;Montant(EUROS)" ou
     *   "Date;Date de valeur;Debit;Credit;Libelle;Solde"), eventuellement
     *   precede de lignes de metadonnees ("Numero Compte;...", "Solde;..."),
     *   ignorees. Ses colonnes sont reconnues par leur nom (voir layoutFromHeader).
     * Le separateur est deduit du fichier (voir detectSeparator).
     */
    static List<OperationLue> lire(List<String> lines) {
        char separator = detectSeparator(lines);
        int headerLineIndex = findHeaderLineIndex(lines, separator);
        CsvLayout layout = headerLineIndex >= 0
                ? layoutFromHeader(splitCsvLine(lines.get(headerLineIndex), separator))
                : CsvLayout.HOMEBANK_DEFAULT;
        int firstDataLine = headerLineIndex >= 0 ? headerLineIndex + 1 : 0;

        List<CsvRecord> records = new ArrayList<>();
        int i = firstDataLine;
        while (i < lines.size()) {
            // Un enregistrement peut s'etendre sur plusieurs lignes (champ entre guillemets).
            int lastLine = lines.get(i).isBlank() ? i : endOfCsvRecord(lines, i, separator, layout.dateIdx());
            if (!lines.get(i).isBlank()) {
                String csvRecord = String.join("\n", lines.subList(i, lastLine + 1));
                records.add(new CsvRecord(i + 1, splitCsvLine(csvRecord, separator)));
            }
            i = lastLine + 1;
        }

        // Ordre jour/mois decide pour tout le fichier (voir ValeursReleve#ordreDuFichier).
        ValeursReleve.OrdreDate ordre = ValeursReleve.ordreDuFichier(
                records.stream().map(r -> csvField(r.fields(), layout.dateIdx())).toList());
        CsvFormat format = new CsvFormat(layout, layout.minRequiredFields(), ordre);
        return records.stream().map(r -> readCsvLine(r, format)).toList();
    }

    /**
     * Enregistrement de donnees du fichier, deja decoupe en champs, et son
     * numero de ligne. equals/hashCode/toString redefinis : par defaut, un
     * record compare ses tableaux par reference (regle Sonar S6218).
     */
    private record CsvRecord(int lineNumber, String[] fields) {

        @Override
        public boolean equals(Object other) {
            return other instanceof CsvRecord(int otherLine, String[] otherFields)
                    && lineNumber == otherLine && Arrays.equals(fields, otherFields);
        }

        @Override
        public int hashCode() {
            return 31 * Integer.hashCode(lineNumber) + Arrays.hashCode(fields);
        }

        @Override
        public String toString() {
            return "CsvRecord[lineNumber=" + lineNumber + ", fields=" + Arrays.toString(fields) + "]";
        }
    }

    /** Lignes suivantes examinees pour fermer un champ entre guillemets : un memo reste court. */
    private static final int MAX_CSV_CONTINUATION_LINES = 10;

    /**
     * Derniere ligne de l'enregistrement commence a `start` : un champ entre
     * guillemets peut contenir un retour a la ligne (RFC 4180, memo exporte).
     * Un guillemet isole dans un libelle ne doit pas avaler les operations
     * suivantes : si une ligne portant une date (colonne `dateIdx`) arrive avant
     * le guillemet fermant, ou s'il n'y en a pas, la ligne reste seule.
     */
    static int endOfCsvRecord(List<String> lines, int start, char separator, int dateIdx) {
        StringBuilder csvRecord = new StringBuilder(lines.get(start));
        if (!split(csvRecord.toString(), separator).unclosedQuote()) return start;
        int lastCandidate = Math.min(start + MAX_CSV_CONTINUATION_LINES, lines.size() - 1);
        for (int i = start + 1; i <= lastCandidate; i++) {
            String line = lines.get(i);
            if (isDate(csvField(splitCsvLine(line, separator), dateIdx))) return start;
            csvRecord.append('\n').append(line);
            if (!split(csvRecord.toString(), separator).unclosedQuote()) return i;
        }
        return start;
    }

    /** Lit une ligne de donnees du CSV (voir importCsv), sans rien enregistrer. */
    private static OperationLue readCsvLine(CsvRecord csvRecord, CsvFormat format) {
        String origin = "Ligne " + csvRecord.lineNumber();
        CsvLayout layout = format.layout();

        String[] fields = csvRecord.fields();
        if (fields.length < format.minRequiredFields()) {
            return OperationLue.enErreur(origin, "nombre de colonnes insuffisant");
        }
        try {
            LocalDate date = ValeursReleve.parseDate(csvField(fields, layout.dateIdx()), format.ordre());
            return new OperationLue(origin, date, csvAmount(fields, layout),
                    csvText(fields, layout.payeeIdx()), csvText(fields, layout.memoIdx()),
                    csvText(fields, layout.categoryIdx()), null);
        } catch (RuntimeException e) {
            return OperationLue.enErreur(origin, ValeursReleve.describeError(e));
        }
    }

    private static String csvText(String[] fields, int idx) {
        return withoutSpreadsheetGuard(csvField(fields, idx));
    }

    /**
     * Retire l'apostrophe ajoutee par l'export (voir csvExport.js cote
     * frontend) devant un texte qu'un tableur prendrait pour une formule :
     * reimporter son propre export doit retrouver le texte d'origine.
     */
    static String withoutSpreadsheetGuard(String text) {
        if (text.length() < 2 || text.charAt(0) != '\'') return text;
        String guarded = text.substring(1);
        String visible = guarded.stripLeading();
        boolean looksLikeFormula = !visible.isEmpty() && "=+-@".indexOf(visible.charAt(0)) >= 0;
        return looksLikeFormula ? guarded : text;
    }

    /**
     * Cherche la ligne d'en-tete (voir dateColumn), en ignorant les lignes de
     * metadonnees d'un export bancaire qui la precedent ("Numero Compte;...",
     * "Compte;FR76...;EUR"). La recherche s'arrete a la premiere ligne qui
     * commence par une date valide : le fichier est alors sans en-tete (repli
     * sur CsvLayout.HOMEBANK_DEFAULT).
     */
    private static int findHeaderLineIndex(List<String> lines, char separator) {
        for (int i = 0; i < lines.size(); i++) {
            String[] fields = splitCsvLine(lines.get(i), separator);
            if (isHeader(fields)) return i;
            if (isDatedRow(fields)) return -1;
        }
        return -1;
    }

    private static boolean isHeader(String[] fields) {
        return fields.length >= MIN_COLUMNS && dateColumn(normalizedColumns(fields)) >= 0;
    }

    private static boolean isDatedRow(String[] fields) {
        return fields.length >= MIN_COLUMNS && isDate(fields[0]);
    }

    private static List<String> normalizedColumns(String[] header) {
        return Arrays.stream(header).map(LecteurCsv::normalizeHeader).toList();
    }

    /**
     * Colonne de date d'un en-tete : la premiere si son nom commence par
     * "date" ("Date", "Date de l'operation", "dateOp"...), sinon la premiere
     * nommee ainsi ("Compte;Date;...", "Booking Date,..."), a condition
     * qu'une colonne de montant confirme qu'il s'agit bien d'un en-tete ; -1
     * si la ligne n'en est pas un.
     */
    private static int dateColumn(List<String> columns) {
        if (columns.getFirst().startsWith("date")) return 0;
        boolean hasAmount = amountColumn(columns, AMOUNT_HEADERS) >= 0
                || (amountColumn(columns, DEBIT_HEADERS) >= 0 && amountColumn(columns, CREDIT_HEADERS) >= 0);
        if (!hasAmount) return -1;
        return IntStream.range(0, columns.size())
                .filter(i -> DATE_WORD.matcher(columns.get(i)).find())
                .findFirst()
                .orElse(-1);
    }

    private static boolean isDate(String raw) {
        try {
            ValeursReleve.parseDate(raw);
            return true;
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    /**
     * Deduit les colonnes utiles de leur NOM : leur seul nombre ne suffit pas,
     * un export "Date;Date de valeur;Debit;Credit;Libelle;Solde" etait pris
     * pour le format HomeBank et son solde importe comme montant. Des colonnes
     * Debit et Credit separees priment sur un "Montant" (ex : "Montant debit",
     * "Montant credit"). Sans colonne de montant reconnue, repli sur les
     * positions connues selon le nombre de colonnes.
     */
    private static CsvLayout layoutFromHeader(String[] header) {
        List<String> columns = normalizedColumns(header);
        int debitIdx = amountColumn(columns, DEBIT_HEADERS);
        int creditIdx = amountColumn(columns, CREDIT_HEADERS);
        boolean separateColumns = debitIdx >= 0 && creditIdx >= 0 && debitIdx != creditIdx;
        // Colonne unique "Debit/Credit" : un montant signe comme un autre.
        int singleColumnIdx = debitIdx >= 0 && debitIdx == creditIdx ? debitIdx : -1;
        int namedAmountIdx = amountColumn(columns, AMOUNT_HEADERS);
        int amountIdx = namedAmountIdx >= 0 ? namedAmountIdx : singleColumnIdx;
        if (!separateColumns && amountIdx < 0) {
            return header.length >= 6 ? CsvLayout.HOMEBANK_DEFAULT : CsvLayout.BANK_STATEMENT;
        }

        List<Integer> amountColumns = separateColumns ? List.of(debitIdx, creditIdx) : List.of(amountIdx);
        int dateIdx = dateColumn(columns);
        int payeeIdx = column(columns, PAYEE_HEADERS);
        if (payeeIdx < 0) payeeIdx = firstTextColumn(columns, dateIdx, amountColumns);
        int memoIdx = column(columns, MEMO_HEADERS);
        return new CsvLayout(dateIdx, payeeIdx, memoIdx == payeeIdx ? -1 : memoIdx,
                separateColumns ? -1 : amountIdx, column(columns, CATEGORY_HEADERS),
                separateColumns ? debitIdx : -1, separateColumns ? creditIdx : -1);
    }

    /** En-tete sans guillemets, accents ni majuscules : "Libellé" et "LIBELLE" se comparent a l'identique. */
    private static String normalizeHeader(String raw) {
        return Normalizer.normalize(stripQuotes(raw), Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT);
    }

    /** Premiere colonne contenant l'un des mots, le premier mot de la liste etant prioritaire ; -1 sinon. */
    private static int column(List<String> columns, List<String> keywords) {
        for (String keyword : keywords) {
            for (int i = 0; i < columns.size(); i++) {
                if (columns.get(i).contains(keyword)) return i;
            }
        }
        return -1;
    }

    /** Comme column, sans les dates ("Date de debit") ni les soldes ("Solde credit"), qui ne sont pas des montants d'operation. */
    private static int amountColumn(List<String> columns, List<String> keywords) {
        List<String> candidates = columns.stream()
                .map(name -> isDateOrBalanceColumn(name) ? "" : name)
                .toList();
        return column(candidates, keywords);
    }

    private static boolean isDateOrBalanceColumn(String name) {
        return name.startsWith("date") || name.contains("solde") || name.contains("balance");
    }

    /** Colonne de libelle d'un en-tete au nom inconnu ("Date;Operation;Montant") : la premiere apres la date qui n'est ni date, ni solde, ni montant. */
    private static int firstTextColumn(List<String> columns, int dateIdx, List<Integer> amountColumns) {
        return IntStream.range(dateIdx + 1, columns.size())
                .filter(i -> !amountColumns.contains(i) && !isDateOrBalanceColumn(columns.get(i))
                        && !DATE_WORD.matcher(columns.get(i)).find())
                .findFirst()
                .orElse(-1);
    }

    /**
     * Montant d'une ligne CSV. Avec des colonnes Debit/Credit, le debit est
     * toujours une depense, qu'il soit ecrit "45,50" ou "-45,50" selon la banque.
     */
    private static BigDecimal csvAmount(String[] fields, CsvLayout layout) {
        if (!layout.hasDebitCreditColumns()) {
            return ValeursReleve.parseAmount(csvField(fields, layout.amountIdx()));
        }
        String debit = csvField(fields, layout.debitIdx());
        String credit = csvField(fields, layout.creditIdx());
        if (hasNoAmount(debit) && hasNoAmount(credit)) {
            throw new IllegalArgumentException("montant absent (colonnes Débit et Crédit vides)");
        }
        return absoluteAmount(credit).subtract(absoluteAmount(debit));
    }

    private static boolean hasNoAmount(String raw) {
        return NO_AMOUNT_PLACEHOLDER.matcher(raw).matches();
    }

    private static BigDecimal absoluteAmount(String raw) {
        return hasNoAmount(raw) ? BigDecimal.ZERO : ValeursReleve.parseAmount(raw).abs();
    }

    /** Format d'un CSV en cours d'import : colonnes, nombre minimal de colonnes d'une ligne de donnees et ordre jour/mois. */
    private record CsvFormat(CsvLayout layout, int minRequiredFields, ValeursReleve.OrdreDate ordre) {}

    /**
     * Separateur du fichier : celui qui fait apparaitre, le plus tot dans le
     * fichier, un en-tete ou une ligne commencant par une date. Les lignes de
     * metadonnees qui precedent ("Titulaire : DUPONT, Jean") ne comptent donc
     * pas : se fier a la premiere ligne faisait lire tout le fichier avec leur
     * virgule, et rejeter chaque operation. Sans ligne reconnue, repli sur ce
     * que contient la premiere ligne.
     */
    static char detectSeparator(List<String> lines) {
        for (String line : lines) {
            for (char separator : SEPARATORS) {
                String[] fields = splitCsvLine(line, separator);
                if (isHeader(fields) || isDatedRow(fields)) return separator;
            }
        }
        String first = lines.stream().filter(l -> !l.isBlank()).findFirst().orElse("");
        return SEPARATORS.stream()
                .filter(separator -> splitCsvLine(first, separator).length > 1)
                .findFirst()
                .orElse(';');
    }

    static String[] splitCsvLine(String line) {
        return splitCsvLine(line, ';');
    }

    /** Champs d'une ligne CSV (voir split). Le contenu n'est pas rogne : voir csvField. */
    static String[] splitCsvLine(String line, char separator) {
        return split(line, separator).fields().toArray(String[]::new);
    }

    /** Champs d'un enregistrement ; `unclosedQuote` : l'un d'eux commence par un guillemet jamais referme. */
    private record Decoupage(List<String> fields, boolean unclosedQuote) {}

    /**
     * Decoupe une ligne CSV en respectant les guillemets : un libelle bancaire
     * entre guillemets peut contenir lui-meme le separateur ("VIR SEPA ACME;
     * REF 2024-03"), qu'un simple split decoupait en deux, decalant toutes les
     * colonnes suivantes (montant lu dans la mauvaise colonne). Les guillemets
     * entourant un champ sont retires, et "" a l'interieur d'un champ entre
     * guillemets vaut un guillemet (RFC 4180). Un guillemet n'encadre un champ
     * qu'a son debut, et seulement s'il est referme : isole dans un libelle
     * (PIZZA 12" MAXI), c'est un caractere comme un autre ; il avalait sinon
     * la fin de la ligne, montant compris.
     */
    private static Decoupage split(String line, char separator) {
        List<String> fields = new ArrayList<>();
        boolean unclosedQuote = false;
        int start = 0;
        while (start <= line.length()) {
            int opening = skipSpaces(line, start);
            boolean quoted = opening < line.length() && line.charAt(opening) == '"';
            int closing = quoted ? closingQuote(line, opening + 1, separator) : -1;
            unclosedQuote |= quoted && closing < 0;
            int end = line.indexOf(separator, closing < 0 ? start : closing + 1);
            if (end < 0) end = line.length();
            String raw = line.substring(start, end);
            fields.add(closing < 0 || !hasOddQuoteCount(raw)
                    ? withoutPairedQuotes(raw)
                    : line.substring(opening + 1, closing).replace("\"\"", "\""));
            start = end + 1;
        }
        return new Decoupage(fields, unclosedQuote);
    }

    private static boolean hasOddQuoteCount(String text) {
        return text.chars().filter(c -> c == '"').count() % 2 == 1;
    }

    /**
     * Texte d'un champ sans ses paires de guillemets, "" entre guillemets
     * valant un guillemet. Celles du milieu d'un libelle (CAFE "LE BON") sont
     * retirees aussi : les lignes deja importees et les motifs de tiers sont
     * enregistres sans elles, et ne seraient plus reconnus. Un guillemet
     * isole reste tel quel.
     */
    private static String withoutPairedQuotes(String raw) {
        if (hasOddQuoteCount(raw)) return raw;
        StringBuilder text = new StringBuilder();
        boolean inQuotes = false;
        int i = 0;
        while (i < raw.length()) {
            char c = raw.charAt(i);
            if (c != '"') {
                text.append(c);
            } else if (inQuotes && i + 1 < raw.length() && raw.charAt(i + 1) == '"') {
                text.append('"');
                i++; // guillemet double "" : un seul guillemet dans la valeur
            } else {
                inQuotes = !inQuotes;
            }
            i++;
        }
        return text.toString();
    }

    /** Guillemet fermant d'un champ : suivi du separateur ou de la fin de ligne, les autres font partie du texte ; -1 s'il n'y en a pas. */
    private static int closingQuote(String line, int from, char separator) {
        int i = line.indexOf('"', from);
        while (i >= 0) {
            int next = skipSpaces(line, i + 1);
            if (next == line.length() || line.charAt(next) == separator) return i;
            boolean escaped = line.charAt(i + 1) == '"';
            i = line.indexOf('"', escaped ? i + 2 : i + 1);
        }
        return -1;
    }

    private static int skipSpaces(String line, int from) {
        int i = from;
        while (i < line.length() && line.charAt(i) == ' ') i++;
        return i;
    }

    /** Valeur d'un champ CSV a une position donnee, guillemets et espaces retires ; "" si la colonne n'existe pas pour ce format. */
    private static String csvField(String[] fields, int idx) {
        return (idx >= 0 && idx < fields.length) ? stripQuotes(fields[idx]) : "";
    }

    /** Retire un encadrement par des guillemets doubles (export bancaire), sinon se contente de trim(). */
    private static String stripQuotes(String raw) {
        String trimmed = raw.trim();
        if (trimmed.length() >= 2 && trimmed.startsWith("\"") && trimmed.endsWith("\"")) {
            return trimmed.substring(1, trimmed.length() - 1).trim();
        }
        return trimmed;
    }

    private LecteurCsv() {
    }
}
