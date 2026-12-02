package com.homebank.config;

import com.homebank.model.*;
import com.homebank.repository.*;
import com.homebank.service.ServiceTiers;
import com.homebank.utils.TypeCompte;
import com.homebank.utils.ModePaiement;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;

/**
 * Jette de donnees de demonstration, chargee UNIQUEMENT quand le profil
 * Spring "test" est actif (voir application-test.properties, base H2 en
 * memoire). N'a strictement aucun effet sur la base PostgreSQL "reelle"
 * utilisee par le jar en fonctionnement normal.
 * <p>
 * Lancement depuis IntelliJ : Run > Edit Configurations > selectionner (ou
 * creer) la configuration de l'application Spring Boot > champ
 * "Active profiles" = test. Ou en ligne de commande :
 *   mvn spring-boot:run -Dspring-boot.run.profiles=test
 */
@Component
@Profile("test")
public class TestDataSeeder implements CommandLineRunner {

    // Tiers de demonstration cites plusieurs fois (regles de reconnaissance, transactions).
    private static final String TIERS_EMPLOYEUR = "Employeur";
    private static final String TIERS_BISTROT = "Le Bistrot";
    private static final String TIERS_BAILLEUR = "Bailleur";
    private static final String TIERS_PHARMACIE = "Pharmacie";

    private static final Logger log = LoggerFactory.getLogger(TestDataSeeder.class);
    private static final String CARREFOUR = "Carrefour";
    private static final String COURSES_DE_LA_SEMAINE = "Courses de la semaine";
    private static final String NETFLIX = "Netflix";

    private final DepotCompte accountRepository;
    private final DepotCategorie categoryRepository;
    private final DepotTiers payeeRepository;
    private final DepotTransaction transactionRepository;
    private final DepotPret loanRepository;
    private final DepotDernierImport lastImportRepository;
    private final ServiceTiers payeeService;

    public TestDataSeeder(DepotCompte accountRepository,
                           DepotCategorie categoryRepository,
                           DepotTiers payeeRepository,
                           DepotTransaction transactionRepository,
                           DepotPret loanRepository,
                           DepotDernierImport lastImportRepository,
                           ServiceTiers payeeService) {
        this.accountRepository = accountRepository;
        this.categoryRepository = categoryRepository;
        this.payeeRepository = payeeRepository;
        this.transactionRepository = transactionRepository;
        this.loanRepository = loanRepository;
        this.lastImportRepository = lastImportRepository;
        this.payeeService = payeeService;
    }

    @Override
    public void run(String... args) {
        log.info("Profil 'test' actif : chargement des donnees de demonstration (H2 en memoire)...");
        LocalDate today = LocalDate.now(ZoneId.systemDefault());

        // L'ordre des etapes fixe les identifiants generes : ne pas le changer
        // sans verifier les tests qui s'appuient sur ces donnees.
        ComptesDemo comptes = new ComptesDemo(
                account("Compte courant", TypeCompte.CHECKING, new BigDecimal("1500.00")),
                account("Livret A", TypeCompte.SAVINGS, new BigDecimal("8000.00")),
                account("Carte de crédit", TypeCompte.CREDIT_CARD, BigDecimal.ZERO));
        CategoriesDemo categories = seedCategories();
        seedPayees(categories);
        seedRecentMonths(today, comptes, categories);
        seedYearAgoHistory(today, comptes, categories);
        seedInternalTransfer(today, comptes);
        seedLoan(today);
        seedSpecialCases(today, comptes, categories);
        seedLastImport();
        seedArchivedAccount(today, categories);

        log.info("Données de démonstration chargées : {} comptes, {} catégories, {} tiers, {} transactions, {} prêt(s).",
                accountRepository.count(), categoryRepository.count(), payeeRepository.count(),
                transactionRepository.count(), loanRepository.count());
    }

    private record ComptesDemo(Compte courant, Compte epargne, Compte carte) {
    }

    private record CategoriesDemo(Categorie alimentation, Categorie supermarche, Categorie restaurant,
                                  Categorie loyer, Categorie energie, Categorie taxeFonciere,
                                  Categorie abonnements, Categorie ancienAbonnement, Categorie cinema,
                                  Categorie transport, Categorie sante, Categorie salaire) {
    }

    private CategoriesDemo seedCategories() {
        Categorie alimentation = rootCategory("Alimentation", Categorie.TypeCategorie.EXPENSE);
        Categorie supermarche = childCategory("Supermarché", alimentation);
        Categorie restaurant = childCategory("Restaurant", alimentation);

        Categorie logement = rootCategory("Logement", Categorie.TypeCategorie.EXPENSE);
        Categorie loyer = childCategory("Loyer", logement);
        Categorie energie = childCategory("Énergie", logement);
        // Categorie "annuelle" (voir Categorie#annualized) : la taxe fonciere,
        // payee en une fois, est lissee sur 12 mois dans les rapports.
        Categorie taxeFonciere = annualChildCategory("Taxe foncière", logement);

        Categorie loisirs = rootCategory("Loisirs", Categorie.TypeCategorie.EXPENSE);
        Categorie abonnements = childCategory("Abonnements", loisirs);
        // Categorie masquee (voir Categorie#hidden) : exclue des autocompletes
        // mais conservee pour l'historique, ex-poste d'un abonnement resilie.
        Categorie ancienAbonnement = hiddenChildCategory("Ancien abonnement résilié", loisirs);
        // Utilisee seulement l'an dernier (voir seedYearAgoHistory) : ligne « tombee a zero ».
        Categorie cinema = childCategory("Cinéma", loisirs);

        Categorie transport = rootCategory("Transport", Categorie.TypeCategorie.EXPENSE);
        Categorie sante = rootCategory("Santé", Categorie.TypeCategorie.EXPENSE);

        Categorie salaire = rootCategory("Salaire", Categorie.TypeCategorie.INCOME);

        return new CategoriesDemo(alimentation, supermarche, restaurant, loyer, energie, taxeFonciere,
                abonnements, ancienAbonnement, cinema, transport, sante, salaire);
    }

    /** Tiers enregistres avec leur motif de reconnaissance (auto-catégorisation). */
    private void seedPayees(CategoriesDemo categories) {
        payee(CARREFOUR, CARREFOUR, null, categories.supermarche());
        payee(TIERS_EMPLOYEUR, "Employeur;Virement salaire", null, categories.salaire());
        payee(TIERS_BAILLEUR, "Bailleur;Loyer", null, categories.loyer());
        payee(NETFLIX, NETFLIX, new BigDecimal("15.00"), categories.abonnements());
        payee(TIERS_PHARMACIE, TIERS_PHARMACIE, null, categories.sante());
    }

    /** Transactions des 4 derniers mois et du mois en cours : revenus et depenses variees. */
    private void seedRecentMonths(LocalDate today, ComptesDemo comptes, CategoriesDemo categories) {
        Compte courant = comptes.courant();
        for (int monthsAgo = 4; monthsAgo >= 0; monthsAgo--) {
            LocalDate monthStart = today.withDayOfMonth(1).minusMonths(monthsAgo);

            // Salaire, le dernier jour "raisonnable" du mois (le 28), en virement
            // permanent recu. Seuls les virements INTERNES (deux transactions liees,
            // voir Transaction#isInternalTransfer) sont exclus des rapports, pas le
            // mode de paiement « Virement » en lui-meme.
            transaction(new TransactionCore(courant, monthStart.withDayOfMonth(28), new BigDecimal("2400.00")),
                    TIERS_EMPLOYEUR, "Virement salaire", categories.salaire(), ModePaiement.STANDING_ORDER, true, false);

            // Loyer, prelevement du 3
            transaction(new TransactionCore(courant, monthStart.plusDays(2), new BigDecimal("-850.00")),
                    TIERS_BAILLEUR, "Loyer mensuel", categories.loyer(), ModePaiement.DIRECT_DEBIT, true, true);

            // Courses, plusieurs fois dans le mois
            transaction(new TransactionCore(courant, monthStart.plusDays(5), new BigDecimal("-64.30")),
                    CARREFOUR, COURSES_DE_LA_SEMAINE, categories.supermarche(), ModePaiement.CARD, true, false);
            transaction(new TransactionCore(courant, monthStart.plusDays(14), new BigDecimal("-48.90")),
                    CARREFOUR, COURSES_DE_LA_SEMAINE, categories.supermarche(), ModePaiement.CARD, true, false);
            transaction(new TransactionCore(courant, monthStart.plusDays(21), new BigDecimal("-52.10")),
                    CARREFOUR, COURSES_DE_LA_SEMAINE, categories.supermarche(), ModePaiement.CARD, true, false);

            // Restaurant, occasionnel
            transaction(new TransactionCore(courant, monthStart.plusDays(9), new BigDecimal("-38.50")),
                    TIERS_BISTROT, "Déjeuner", categories.restaurant(), ModePaiement.CARD, true, false);

            // Netflix, abonnement mensuel recurrent
            transaction(new TransactionCore(comptes.carte(), monthStart.plusDays(1), new BigDecimal("-15.00")),
                    NETFLIX, "Abonnement", categories.abonnements(), ModePaiement.DIRECT_DEBIT, true, true);

            // Energie
            transaction(new TransactionCore(courant, monthStart.plusDays(10), new BigDecimal("-72.40")),
                    "Fournisseur énergie", "Facture électricité/gaz", categories.energie(), ModePaiement.DIRECT_DEBIT, true, true);

            // Transport
            transaction(new TransactionCore(courant, monthStart.plusDays(3), new BigDecimal("-45.00")),
                    "Réseau transport", "Pass mensuel", categories.transport(), ModePaiement.CARD, true, false);

            // Sur le mois en cours uniquement : quelques transactions "en attente"
            // (comme si elles venaient d'etre importees), pour illustrer le
            // rapprochement bancaire.
            if (monthsAgo == 0) {
                transaction(new TransactionCore(courant, today.minusDays(1), new BigDecimal("-19.90")),
                        "Boulangerie du coin", null, categories.alimentation(), ModePaiement.CARD, false, false);
                transaction(new TransactionCore(courant, today, new BigDecimal("-9.50")),
                        "Station essence", null, categories.transport(), ModePaiement.CARD, false, false);
            }
        }
    }

    /**
     * Memes mois un an plus tot que les mois de demonstration deja termines
     * (le mois en cours est hors de la fenetre d'analyse, qui s'arrete au
     * dernier mois complet : le decalage de 12 mois commence donc a 13), pour que les
     * colonnes « 12 mois préc. » / « Évol. » du tableau de bord et la ligne
     * « vs <mois> » des cartes aient quelque chose a comparer. Montants choisis
     * pour illustrer chaque cas : hausse (salaire, loyer, courses), baisse
     * (restaurant, energie), ecart faible affiche en couleur neutre (Netflix,
     * moins de 10 € sur un an), categorie nouvelle (Transport, Santé : rien
     * l'an dernier) et categorie tombee a zero (Cinéma : rien cette annee).
     */
    private void seedYearAgoHistory(LocalDate today, ComptesDemo comptes, CategoriesDemo categories) {
        for (int monthsAgo = 16; monthsAgo >= 13; monthsAgo--) {
            LocalDate monthStart = today.withDayOfMonth(1).minusMonths(monthsAgo);
            transaction(new TransactionCore(comptes.courant(), monthStart.withDayOfMonth(28), new BigDecimal("2300.00")),
                    TIERS_EMPLOYEUR, "Virement salaire", categories.salaire(), ModePaiement.STANDING_ORDER, true, false);
            transaction(new TransactionCore(comptes.courant(), monthStart.plusDays(2), new BigDecimal("-820.00")),
                    TIERS_BAILLEUR, "Loyer mensuel", categories.loyer(), ModePaiement.DIRECT_DEBIT, true, true);
            transaction(new TransactionCore(comptes.courant(), monthStart.plusDays(6), new BigDecimal("-58.20")),
                    CARREFOUR, COURSES_DE_LA_SEMAINE, categories.supermarche(), ModePaiement.CARD, true, false);
            transaction(new TransactionCore(comptes.courant(), monthStart.plusDays(20), new BigDecimal("-99.20")),
                    CARREFOUR, COURSES_DE_LA_SEMAINE, categories.supermarche(), ModePaiement.CARD, true, false);
            transaction(new TransactionCore(comptes.courant(), monthStart.plusDays(9), new BigDecimal("-62.00")),
                    TIERS_BISTROT, "Déjeuner", categories.restaurant(), ModePaiement.CARD, true, false);
            transaction(new TransactionCore(comptes.carte(), monthStart.plusDays(1), new BigDecimal("-13.49")),
                    NETFLIX, "Abonnement", categories.abonnements(), ModePaiement.DIRECT_DEBIT, true, true);
            transaction(new TransactionCore(comptes.courant(), monthStart.plusDays(10), new BigDecimal("-91.30")),
                    "Fournisseur énergie", "Facture électricité/gaz", categories.energie(), ModePaiement.DIRECT_DEBIT, true, true);
            transaction(new TransactionCore(comptes.carte(), monthStart.plusDays(17), new BigDecimal("-11.50")),
                    "Cinéma Le Rex", "Séance", categories.cinema(), ModePaiement.CARD, true, false);
        }
    }

    /** Petit virement interne courant -> epargne, le mois dernier (deux transactions liees). */
    private void seedInternalTransfer(LocalDate today, ComptesDemo comptes) {
        LocalDate transferDate = today.minusMonths(1).withDayOfMonth(15);
        Transaction debit = new Transaction();
        debit.setAccount(comptes.courant());
        debit.setDate(transferDate);
        debit.setAmount(new BigDecimal("-200.00"));
        debit.setPaymentMode(ModePaiement.TRANSFER);
        debit.setValidated(true);
        Transaction savedDebit = transactionRepository.save(debit);

        Transaction credit = new Transaction();
        credit.setAccount(comptes.epargne());
        credit.setDate(transferDate);
        credit.setAmount(new BigDecimal("200.00"));
        credit.setPaymentMode(ModePaiement.TRANSFER);
        credit.setValidated(true);
        credit.setTransferTransaction(savedDebit);
        Transaction savedCredit = transactionRepository.save(credit);
        savedDebit.setTransferTransaction(savedCredit);
        transactionRepository.save(savedDebit);
    }

    /** Un pret immobilier de demonstration. */
    private void seedLoan(LocalDate today) {
        Pret loan = new Pret();
        loan.setName("Prêt immobilier - Résidence principale");
        loan.setPrincipal(new BigDecimal("220000.00"));
        loan.setAnnualRate(new BigDecimal("3.250"));
        loan.setTermMonths(240);
        loan.setStartDate(today.minusYears(3).withDayOfMonth(5));
        loan.setMonthlyPayment(new BigDecimal("1254.32"));
        loan.setMonthlyInsurance(new BigDecimal("38.50"));
        loan.setNotes("Donnée de démonstration (profil test)");
        loanRepository.save(loan);
    }

    /** Cas particuliers illustres par les ecrans : categorie masquee, annualisee, depense exceptionnelle, doublon. */
    private void seedSpecialCases(LocalDate today, ComptesDemo comptes, CategoriesDemo categories) {
        Compte courant = comptes.courant();
        // Vieil historique sur une categorie masquee (abonnement resilie il y a longtemps)
        transaction(new TransactionCore(comptes.carte(), today.minusMonths(8).withDayOfMonth(6), new BigDecimal("-29.99")),
                "Salle de sport", "Abonnement (résilié depuis)", categories.ancienAbonnement(), ModePaiement.DIRECT_DEBIT, true, false);

        // Taxe fonciere : payee en une fois, categorie annualisee (lissee sur 12 mois dans les rapports)
        transaction(new TransactionCore(courant, today.minusMonths(3).withDayOfMonth(10), new BigDecimal("-980.00")),
                "Trésor public", "Taxe foncière", categories.taxeFonciere(), ModePaiement.DIRECT_DEBIT, true, false);

        // Depense exceptionnelle (voir Transaction#exceptional), exclue des moyennes/tendances
        Transaction exceptional = transaction(
                new TransactionCore(courant, today.minusMonths(1).withDayOfMonth(20), new BigDecimal("-3200.00")),
                "Garage Dupont", "Achat voiture d'occasion", categories.transport(), ModePaiement.CHEQUE, true, false);
        exceptional.setExceptional(true);
        transactionRepository.save(exceptional);

        // Doublon volontaire (import CSV importe deux fois par erreur), pour demo de l'onglet "Doublons"
        transaction(new TransactionCore(courant, today.minusDays(12), new BigDecimal("-18.40")),
                TIERS_PHARMACIE, "Ordonnance", categories.sante(), ModePaiement.CARD, false, false);
        transaction(new TransactionCore(courant, today.minusDays(12), new BigDecimal("-18.40")),
                TIERS_PHARMACIE, "Ordonnance", categories.sante(), ModePaiement.CARD, false, false);
    }

    /** Date du "dernier import" (voir ServiceDernierImport), affichee dans l'export PDF du tableau de bord. */
    private void seedLastImport() {
        DernierImport lastImport = new DernierImport();
        lastImport.setId(1L);
        lastImport.setDateHeure(LocalDateTime.now(ZoneId.systemDefault()).minusHours(3));
        lastImportRepository.save(lastImport);
    }

    /**
     * Compte archive (voir ServiceCompte#ensureNotArchived) : ancien compte
     * clos, solde a zero, dont l'historique reste consultable mais qui
     * n'accepte plus de nouvelle transaction et n'apparait plus dans la
     * sidebar ni dans les listes de saisie.
     */
    private void seedArchivedAccount(LocalDate today, CategoriesDemo categories) {
        Compte ancienCompte = account("Ancien compte joint", TypeCompte.CHECKING, new BigDecimal("45.00"));
        transaction(new TransactionCore(ancienCompte, today.withDayOfMonth(1).minusMonths(6).plusDays(11), new BigDecimal("-45.00")),
                TIERS_BISTROT, "Dîner", categories.restaurant(), ModePaiement.CARD, true, false);
        ancienCompte.setArchived(true);
        accountRepository.save(ancienCompte);
    }

    private Compte account(String name, TypeCompte type, BigDecimal initialBalance) {
        Compte a = new Compte();
        a.setName(name);
        a.setType(type);
        a.setInitialBalance(initialBalance);
        a.setCurrency("EUR");
        return accountRepository.save(a);
    }

    private Categorie rootCategory(String name, Categorie.TypeCategorie type) {
        Categorie c = new Categorie();
        c.setName(name);
        c.setType(type);
        return categoryRepository.save(c);
    }

    private Categorie childCategory(String name, Categorie parent) {
        Categorie c = new Categorie();
        c.setName(name);
        c.setType(parent.getType());
        c.setParent(parent);
        return categoryRepository.save(c);
    }

    private Categorie annualChildCategory(String name, Categorie parent) {
        Categorie c = childCategory(name, parent);
        c.setAnnualized(true);
        return categoryRepository.save(c);
    }

    private Categorie hiddenChildCategory(String name, Categorie parent) {
        Categorie c = childCategory(name, parent);
        c.setHidden(true);
        return categoryRepository.save(c);
    }

    private void payee(String name, String pattern, BigDecimal amount, Categorie category) {
        Tiers p = new Tiers();
        p.setName(name);
        p.setPattern(pattern);
        p.setAmount(amount);
        p.setCategory(category);
        payeeRepository.save(p);
    }

    /**
     * Regroupe compte/date/montant, communs a chaque transaction de demo,
     * pour ramener transaction(...) a 7 parametres (regle Sonar : 7 max).
     */
    private record TransactionCore(Compte account, LocalDate date, BigDecimal amount) {
    }

    /**
     * `payeeName` passe par la meme reconnaissance/creation automatique que
     * l'import ou la saisie manuelle (voir ServiceTiers#resolveOrCreate),
     * pour que les donnees de demo utilisent exactement le meme chemin que
     * du code reel : un nom deja enregistre via payee(...) rejoint le meme
     * tiers, un nom inconnu (ex : "Le Bistrot") en cree un a la volee.
     */
    private Transaction transaction(TransactionCore core, String payeeName, String memo, Categorie category,
                                     ModePaiement mode, boolean validated, boolean periodicExpense) {
        Transaction t = new Transaction();
        t.setAccount(core.account());
        t.setDate(core.date());
        t.setAmount(core.amount());
        t.setPayee(payeeName != null ? payeeService.resolveOrCreate(payeeName, core.amount()) : null);
        t.setMemo(memo);
        t.setCategory(category);
        t.setPaymentMode(mode);
        t.setValidated(validated);
        t.setPeriodicExpense(periodicExpense);
        return transactionRepository.save(t);
    }
}
