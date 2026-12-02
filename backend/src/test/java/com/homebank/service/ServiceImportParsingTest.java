package com.homebank.service;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.Year;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Lecture des montants et dates tels qu'ecrits dans les releves bancaires importes (voir ServiceImport). */
class ServiceImportParsingTest {

    @Test
    void withoutSpreadsheetGuard_retireLApostropheAjouteeParLExport() {
        assertThat(LecteurCsv.withoutSpreadsheetGuard("'=HYPERLINK(1)")).isEqualTo("=HYPERLINK(1)");
        assertThat(LecteurCsv.withoutSpreadsheetGuard("'-remise")).isEqualTo("-remise");
        assertThat(LecteurCsv.withoutSpreadsheetGuard("'  @note")).isEqualTo("  @note");
    }

    @Test
    void withoutSpreadsheetGuard_laisseLesAutresTextesIntacts() {
        assertThat(LecteurCsv.withoutSpreadsheetGuard("'Auberge")).isEqualTo("'Auberge");
        assertThat(LecteurCsv.withoutSpreadsheetGuard("'")).isEqualTo("'");
        assertThat(LecteurCsv.withoutSpreadsheetGuard("=brut")).isEqualTo("=brut");
        assertThat(LecteurCsv.withoutSpreadsheetGuard("")).isEmpty();
    }

    @Test
    void parseAmount_accepteLesFormatsDesRelevesBancaires() {
        assertThat(ValeursReleve.parseAmount("-12,50")).isEqualByComparingTo("-12.50");
        assertThat(ValeursReleve.parseAmount("1.234,56")).isEqualByComparingTo("1234.56");
        assertThat(ValeursReleve.parseAmount("1,234.56")).isEqualByComparingTo("1234.56");
        // Espaces insecables (U+00A0, U+202F) des exports Excel francais
        assertThat(ValeursReleve.parseAmount("1\u00A0234,56")).isEqualByComparingTo("1234.56");
        assertThat(ValeursReleve.parseAmount("-1\u202F234,56 €")).isEqualByComparingTo("-1234.56");
        assertThat(ValeursReleve.parseAmount("\u221245,00")).isEqualByComparingTo("-45.00");
        assertThat(ValeursReleve.parseAmount("1'234.50 EUR")).isEqualByComparingTo("1234.50");
    }

    @Test
    void parseAmount_lesMilliersSansDecimalesNeSontPasDesCentimes() {
        assertThat(ValeursReleve.parseAmount("-1,234")).isEqualByComparingTo("-1234");
        assertThat(ValeursReleve.parseAmount("1.234")).isEqualByComparingTo("1234");
        assertThat(ValeursReleve.parseAmount("1.234.567")).isEqualByComparingTo("1234567");
        assertThat(ValeursReleve.parseAmount("1,234,567")).isEqualByComparingTo("1234567");
        // Partie entiere nulle ou chiffres apres la virgule moins nombreux : decimales.
        assertThat(ValeursReleve.parseAmount("0,123")).isEqualByComparingTo("0.12");
        assertThat(ValeursReleve.parseAmount("12,5")).isEqualByComparingTo("12.50");
    }

    @Test
    void parseAmount_accepteLesNegatifsComptablesEtLesDevises() {
        assertThat(ValeursReleve.parseAmount("12,50-")).isEqualByComparingTo("-12.50");
        assertThat(ValeursReleve.parseAmount("(12,50)")).isEqualByComparingTo("-12.50");
        assertThat(ValeursReleve.parseAmount("–12,50")).isEqualByComparingTo("-12.50");
        assertThat(ValeursReleve.parseAmount("-12,50 eur")).isEqualByComparingTo("-12.50");
        assertThat(ValeursReleve.parseAmount("$12.50")).isEqualByComparingTo("12.50");
    }

    @Test
    void parseDate_accepteLesFormatsAnneeDabordEtIgnoreLHeure() {
        LocalDate attendue = LocalDate.of(2026, 5, 1);
        assertThat(ValeursReleve.parseDate("2026/05/01")).isEqualTo(attendue);
        assertThat(ValeursReleve.parseDate("20260501")).isEqualTo(attendue);
        assertThat(ValeursReleve.parseDate("01/05/2026 14:32")).isEqualTo(attendue);
        assertThat(ValeursReleve.parseDate("2026-05-01T14:32:00")).isEqualTo(attendue);
    }

    @Test
    void parseAmount_rameneAuCentimeEtRefuseUnMontantDemesure() {
        assertThat(ValeursReleve.parseAmount("150")).isEqualTo(new java.math.BigDecimal("150.00"));
        assertThatThrownBy(() -> ValeursReleve.parseAmount("1E999999"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void parseAmount_messageExplicitePourUnMontantIllisible() {
        assertThatThrownBy(() -> ValeursReleve.parseAmount("abc"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Montant non reconnu : abc");
    }

    @Test
    void parseDate_accepteJourEtMoisSurUnOuDeuxChiffres() {
        assertThat(ValeursReleve.parseDate("05/01/2026")).isEqualTo(LocalDate.of(2026, 1, 5));
        assertThat(ValeursReleve.parseDate("5/1/2026")).isEqualTo(LocalDate.of(2026, 1, 5));
        assertThat(ValeursReleve.parseDate(" 05-01-26 ")).isEqualTo(LocalDate.of(2026, 1, 5));
        assertThat(ValeursReleve.parseDate("2026-01-05")).isEqualTo(LocalDate.of(2026, 1, 5));
        assertThat(ValeursReleve.parseDate("05.01.2026")).isEqualTo(LocalDate.of(2026, 1, 5));
        // Format US en dernier recours seulement (13 ne peut pas etre un mois)
        assertThat(ValeursReleve.parseDate("01/13/2026")).isEqualTo(LocalDate.of(2026, 1, 13));
    }

    @Test
    void parseDate_accepteLesPointsAvecUneAnneeSurDeuxChiffres() {
        assertThat(ValeursReleve.parseDate("05.01.26")).isEqualTo(LocalDate.of(2026, 1, 5));
    }

    @Test
    void parseDate_uneAnneeSurDeuxChiffresDAvant2000ResteDansLePasse() {
        // Historique HomeBank d'avant 2000 : importe sinon en 2085/2099, dans le futur.
        assertThat(ValeursReleve.parseDate("31/12/85")).isEqualTo(LocalDate.of(1985, 12, 31));
        assertThat(ValeursReleve.parseDate("15-01-99")).isEqualTo(LocalDate.of(1999, 1, 15));
        assertThat(ValeursReleve.parseDate("1/15'99")).isEqualTo(LocalDate.of(1999, 1, 15));
    }

    @Test
    void parseDate_uneAnneeSurDeuxChiffresCouvreLesVingtProchainesAnnees() {
        int derniereAnnee = Year.now().getValue() + ValeursReleve.ANNEES_A_VENIR_SUR_DEUX_CHIFFRES;
        String deuxChiffres = String.format("%02d", derniereAnnee % 100);
        String suivante = String.format("%02d", (derniereAnnee + 1) % 100);

        assertThat(ValeursReleve.parseDate("01/06/" + deuxChiffres).getYear()).isEqualTo(derniereAnnee);
        assertThat(ValeursReleve.parseDate("01/06/" + suivante).getYear()).isEqualTo(derniereAnnee + 1 - 100);
    }

    @Test
    void ordreDuFichier_moisDAbordSiUneDateNAQueCeSens() {
        assertThat(ValeursReleve.ordreDuFichier(List.of("01/05/2026", "01/13/2026")))
                .isEqualTo(ValeursReleve.OrdreDate.MOIS_JOUR);
        // Ambigu de bout en bout, ou annee d'abord : releve francais par defaut.
        assertThat(ValeursReleve.ordreDuFichier(List.of("01/05/2026", "02/03/2026", "2026-01-20")))
                .isEqualTo(ValeursReleve.OrdreDate.JOUR_MOIS);
        // Fichier qui se contredit (13/01 et 01/13) : on garde le jour d'abord.
        assertThat(ValeursReleve.ordreDuFichier(List.of("13/01/2026", "01/13/2026")))
                .isEqualTo(ValeursReleve.OrdreDate.JOUR_MOIS);
    }

    @Test
    void lireQif_litToutUnFichierAmericainMoisDAbord() {
        List<String> qif = List.of("!Type:Bank",
                "D01/13/2026", "T-10.00", "PCafe", "^",
                "D01/05/2026", "T-20.00", "PBoulangerie", "^",
                "D02/03'26", "T-30.00", "PGarage", "^");

        assertThat(LecteurQif.lire(qif)).extracting(OperationLue::date).containsExactly(
                LocalDate.of(2026, 1, 13), LocalDate.of(2026, 1, 5), LocalDate.of(2026, 2, 3));
    }

    @Test
    void lireQif_gardeLeJourDAbordPourUnFichierFrancaisAmbigu() {
        List<String> qif = List.of("!Type:Bank", "D01/05/2026", "T-20.00", "^", "D02/03/2026", "T-30.00", "^");

        assertThat(LecteurQif.lire(qif)).extracting(OperationLue::date)
                .containsExactly(LocalDate.of(2026, 5, 1), LocalDate.of(2026, 3, 2));
    }

    @Test
    void lireCsv_litToutUnFichierAmericainMoisDAbord() {
        List<String> csv = List.of("Date;Libelle;Montant",
                "01-05-2026;Boulangerie;-20,00",
                "01-13-2026;Cafe;-10,00");

        assertThat(LecteurCsv.lire(csv)).extracting(OperationLue::date)
                .containsExactly(LocalDate.of(2026, 1, 5), LocalDate.of(2026, 1, 13));
    }

    @Test
    void parseDate_refuseUnJourInexistantPlutotQueDeLeDeplacer() {
        assertThat(ValeursReleve.parseDate("29/02/2024")).isEqualTo(LocalDate.of(2024, 2, 29));
        assertThatThrownBy(() -> ValeursReleve.parseDate("31/02/2024"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("31/02/2024");
        assertThatThrownBy(() -> ValeursReleve.parseDate("02/30/2024"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void parseDate_accepteLApostropheAvantLAnneeDesQifQuicken() {
        assertThat(ValeursReleve.parseDate("15/01'2024")).isEqualTo(LocalDate.of(2024, 1, 15));
        assertThat(ValeursReleve.parseDate("5/1'24")).isEqualTo(LocalDate.of(2024, 1, 5));
        assertThat(ValeursReleve.parseDate("1/15'24")).isEqualTo(LocalDate.of(2024, 1, 15));
    }

    @Test
    void decodeImportedText_litLUtf8EtRetireLaMarqueBomDExcel() {
        byte[] avecBom = "\uFEFFDate;Libellé;Montant".getBytes(java.nio.charset.StandardCharsets.UTF_8);

        assertThat(ValeursReleve.decodeImportedText(avecBom)).isEqualTo("Date;Libellé;Montant");
    }

    @Test
    void decodeImportedText_litLUtf16AnnonceParSaMarque() {
        String texte = "Date\tLibellé\tMontant";
        java.io.ByteArrayOutputStream petitBoutiste = new java.io.ByteArrayOutputStream();
        petitBoutiste.writeBytes(new byte[]{(byte) 0xFF, (byte) 0xFE});
        petitBoutiste.writeBytes(texte.getBytes(java.nio.charset.StandardCharsets.UTF_16LE));
        // Le jeu de caracteres UTF_16 de Java ecrit la marque gros-boutiste.
        byte[] grosBoutiste = texte.getBytes(java.nio.charset.StandardCharsets.UTF_16);

        assertThat(ValeursReleve.decodeImportedText(petitBoutiste.toByteArray())).isEqualTo(texte);
        assertThat(ValeursReleve.decodeImportedText(grosBoutiste)).isEqualTo(texte);
    }

    @Test
    void decodeImportedText_basculeEnWindows1252PourUnExportBancaireNonUtf8() {
        byte[] windows1252 = "Prélèvement EDF;-45,00 €".getBytes(java.nio.charset.Charset.forName("windows-1252"));

        assertThat(ValeursReleve.decodeImportedText(windows1252)).isEqualTo("Prélèvement EDF;-45,00 €");
    }

    @Test
    void splitCsvLine_respecteLePointVirguleEntreGuillemets() {
        assertThat(LecteurCsv.splitCsvLine("01/03/2024;\"VIR SEPA ACME; REF 2024-03\";-45,50"))
                .containsExactly("01/03/2024", "VIR SEPA ACME; REF 2024-03", "-45,50");
    }

    @Test
    void splitCsvLine_gereLesGuillemetsDoublesEtLesChampsVides() {
        assertThat(LecteurCsv.splitCsvLine("a;\"dit \"\"bonjour\"\"\";;"))
                .containsExactly("a", "dit \"bonjour\"", "", "");
    }

    @Test
    void detectSeparator_pointVirguleVirguleOuTabulation() {
        assertThat(LecteurCsv.detectSeparator(List.of("", "Date;Libelle;Montant"))).isEqualTo(';');
        assertThat(LecteurCsv.detectSeparator(List.of("Date,Libelle,Montant"))).isEqualTo(',');
        assertThat(LecteurCsv.detectSeparator(List.of("Date	Libelle	Montant"))).isEqualTo('	');
        // Virgule decimale d'un montant : un ';' l'emporte toujours.
        assertThat(LecteurCsv.detectSeparator(List.of("01/03/2024;CARREFOUR;-45,50"))).isEqualTo(';');
        // Virgule a l'interieur de guillemets : ignoree.
        assertThat(LecteurCsv.detectSeparator(List.of("\"A, B\""))).isEqualTo(';');
    }

    @Test
    void splitCsvLine_separateurVirgule_respecteLesGuillemets() {
        assertThat(LecteurCsv.splitCsvLine("01/03/2024,\"CARREFOUR, PARIS\",\"-45,50\"", ','))
                .containsExactly("01/03/2024", "CARREFOUR, PARIS", "-45,50");
    }

    @Test
    void isQifTransactionSection_reconnaitLesSectionsDOperations() {
        assertThat(LecteurQif.isQifTransactionSection("!Type:Bank")).isTrue();
        assertThat(LecteurQif.isQifTransactionSection("!type:ccard ")).isTrue();
        assertThat(LecteurQif.isQifTransactionSection("!Type:Oth  L")).isTrue();
        assertThat(LecteurQif.isQifTransactionSection("!Type:Cat")).isFalse();
        assertThat(LecteurQif.isQifTransactionSection("!Type:Invst")).isFalse();
        assertThat(LecteurQif.isQifTransactionSection("!Account")).isFalse();
    }

    @Test
    void endOfCsvRecord_champEntreGuillemetsSurDeuxLignes_lesReunit() {
        List<String> lignes = List.of("01-05-2026;0;;Tiers;\"ligne 1", "ligne 2\";-1.00;;", "02-05-2026;0;;Autre;;-2.00;;");

        assertThat(LecteurCsv.endOfCsvRecord(lignes, 0, ';', 0)).isEqualTo(1);
        assertThat(LecteurCsv.endOfCsvRecord(lignes, 2, ';', 0)).isEqualTo(2);
    }

    @Test
    void endOfCsvRecord_guillemetIsole_nAvalePasLOperationSuivante() {
        List<String> lignes = List.of("01-05-2026;0;;CAFE \"CHEZ;;-1.00;;", "02-05-2026;0;;BAR\" X;;-2.00;;");

        assertThat(LecteurCsv.endOfCsvRecord(lignes, 0, ';', 0)).isZero();
    }

    @Test
    void lireCsv_guillemetIsoleDansUnLibelle_laLigneResteLisible() {
        List<OperationLue> operations = LecteurCsv.lire(List.of("Date;Libelle;Montant",
                "01/05/2026;PIZZA 12\" MAXI;-10,00",
                "02/05/2026;\"CHEZ PAUL;-20,00"));

        assertThat(operations).extracting(OperationLue::error).containsOnlyNulls();
        assertThat(operations).extracting(OperationLue::payeeText).containsExactly("PIZZA 12\" MAXI", "\"CHEZ PAUL");
    }

    @Test
    void splitCsvLine_guillemetsNonDoublesDansUnChampEntreGuillemets() {
        assertThat(LecteurCsv.splitCsvLine("01/05/2026;\"CAFE \"LE BON\" PARIS; 75\";-5,00"))
                .containsExactly("01/05/2026", "CAFE LE BON PARIS; 75", "-5,00");
    }

    /** Lu ainsi depuis toujours : les lignes deja importees et les motifs de tiers sont enregistres sans ces guillemets. */
    @Test
    void lireCsv_pairesDeGuillemetsDUnLibelle_retireesCommeDansLesImportsPrecedents() {
        List<OperationLue> operations = LecteurCsv.lire(List.of("Date;Libelle;Montant",
                "01/05/2026;CAFE \"LE BON\" PARIS;-10,00",
                "02/05/2026;\"\"\"LE BON\"\"\";-10,00",
                "03/05/2026;\"PIZZA 12\" MAXI\";-10,00"));

        assertThat(operations).extracting(OperationLue::payeeText)
                .containsExactly("CAFE LE BON PARIS", "LE BON", "PIZZA 12\" MAXI");
    }

    @Test
    void endOfCsvRecord_guillemetIsoleEnDebutDeChamp_nAvalePasLOperationSuivante() {
        List<String> lignes = List.of("01-05-2026;0;;\"CHEZ PAUL;;-1.00;;", "02-05-2026;0;;\"BAR\";;-2.00;;");

        assertThat(LecteurCsv.endOfCsvRecord(lignes, 0, ';', 0)).isZero();
    }

    @Test
    void detectSeparator_ignoreLePreambuleDuReleve() {
        assertThat(LecteurCsv.detectSeparator(List.of("Titulaire : DUPONT, Jean", "Date;Libelle;Montant"))).isEqualTo(';');
        assertThat(LecteurCsv.detectSeparator(List.of("Compte;FR76;EUR", "Date,Libelle,Montant"))).isEqualTo(',');
    }

    @Test
    void lireCsv_dateAilleursQuEnPremiereColonne() {
        List<OperationLue> operations = LecteurCsv.lire(List.of("Compte;Date;Operation;Montant",
                "FR7612345;01/05/2026;CARREFOUR;-45,50"));

        assertThat(operations).singleElement().satisfies(o -> {
            assertThat(o.error()).isNull();
            assertThat(o.date()).isEqualTo(LocalDate.of(2026, 5, 1));
            assertThat(o.payeeText()).isEqualTo("CARREFOUR");
            assertThat(o.amount()).isEqualByComparingTo("-45.50");
        });
    }

    @Test
    void lireCsv_enTetesAnglaisSansColonneDateEnTete() {
        List<OperationLue> operations = LecteurCsv.lire(List.of(
                "\"Booking Date\",\"Value Date\",\"Partner Name\",\"Type\",\"Amount (EUR)\"",
                "2026-05-01,2026-05-02,\"Carrefour, Paris\",Card,-45.50"));

        assertThat(operations).singleElement().satisfies(o -> {
            assertThat(o.error()).isNull();
            assertThat(o.date()).isEqualTo(LocalDate.of(2026, 5, 1));
            assertThat(o.payeeText()).isEqualTo("Carrefour, Paris");
            assertThat(o.amount()).isEqualByComparingTo("-45.50");
        });
    }
}
