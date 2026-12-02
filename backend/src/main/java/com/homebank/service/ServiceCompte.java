package com.homebank.service;

import com.homebank.dto.CompteDTO;
import com.homebank.mapper.MappeurCompte;
import com.homebank.model.Compte;
import com.homebank.repository.DepotCompte;
import com.homebank.repository.DepotTransaction;
import com.homebank.utils.LongueurTexte;
import com.homebank.utils.Montant;
import com.homebank.utils.TypeCompte;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.stream.Collectors;

@Service
public class ServiceCompte {

    private static final Logger log = LoggerFactory.getLogger(ServiceCompte.class);

    private final DepotCompte accountRepository;
    private final DepotTransaction transactionRepository;
    private final MappeurCompte accountMapper;

    public ServiceCompte(DepotCompte accountRepository, DepotTransaction transactionRepository,
                         MappeurCompte accountMapper) {
        this.accountRepository = accountRepository;
        this.transactionRepository = transactionRepository;
        this.accountMapper = accountMapper;
    }

    public List<CompteDTO> findAll() {
        return accountRepository.findAll().stream()
                .map(accountMapper::toDTO)
                .toList();
    }

    public Compte findById(Long id) {
        return accountRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Compte introuvable : " + id));
    }

    /**
     * Un compte archive est en lecture seule pour les NOUVELLES transactions
     * (saisie, virement, import) : son historique reste consultable et
     * modifiable (categorie, tiers...), mais on n'y ajoute plus rien tant
     * qu'il n'a pas ete desarchive. Statique pour rester verifiee meme quand
     * ServiceCompte est simule dans les tests des services appelants.
     */
    public static void ensureNotArchived(Compte account) {
        if (account.isArchived()) {
            throw new IllegalStateException("Le compte « " + account.getName()
                    + " » est archivé : désarchivez-le pour y ajouter des transactions.");
        }
    }

    public CompteDTO create(CompteDTO payload) {
        ensureUniqueName(trimmedName(payload), null);
        Compte account = new Compte();
        applyPayload(account, payload);
        Compte saved = accountRepository.save(account);
        log.info("Compte cree : {} ({})", saved.getName(), saved.getId());
        return accountMapper.toDTO(saved);
    }

    public CompteDTO update(Long id, CompteDTO payload) {
        Compte existing = findById(id);
        String previousName = existing.getName();
        String previousCurrency = existing.getCurrency();
        if (existing.isArchived() != payload.isArchived()) {
            log.info("Compte {} {}", id, payload.isArchived() ? "archive" : "desarchive");
        } else {
            log.info("Compte modifie : {}", id);
        }
        // Controle AVANT de modifier l'entite : dans une transaction, la requete
        // de controle ecrirait d'abord le nouveau nom, et le compte se
        // trouverait lui-meme (tout renommage etait alors refuse).
        ensureUniqueName(trimmedName(payload), previousName);
        applyPayload(existing, payload);
        ensureCurrencyCanChange(existing, previousCurrency);
        return accountMapper.toDTO(accountRepository.save(existing));
    }

    /**
     * Un virement relie deux comptes de meme devise (voir
     * ServiceOperationsCompte#ensureSameCurrency) : changer celle d'un seul cote
     * rendait ses virements existants impossibles a modifier.
     */
    private void ensureCurrencyCanChange(Compte account, String previousCurrency) {
        if (!account.getCurrency().equalsIgnoreCase(previousCurrency)
                && transactionRepository.existsByAccount_IdAndTransferTransactionIsNotNull(account.getId())) {
            throw new IllegalStateException("La devise de ce compte ne peut pas changer : il est lié à des virements "
                    + "vers d'autres comptes, qui doivent rester dans la même devise.");
        }
    }

    /**
     * Deux comptes de meme nom etaient indiscernables dans les listes de
     * choix (filtre, virement, import). Seul un nouveau nom est controle
     * (creation ou renommage) : un compte deja homonyme reste modifiable
     * tant qu'il garde son nom. `previousName` : nom avant modification,
     * null en creation.
     */
    private void ensureUniqueName(String name, String previousName) {
        if (name.isEmpty()) return; // nom obligatoire : refuse par applyPayload
        boolean renamed = previousName == null || !previousName.equalsIgnoreCase(name);
        if (renamed && accountRepository.existsByNameIgnoreCase(name)) {
            throw new IllegalArgumentException("Un compte « " + name + " » existe déjà.");
        }
    }

    /** Nom saisi sans espaces autour ("" s'il manque). */
    private static String trimmedName(CompteDTO payload) {
        return payload.getName() != null ? payload.getName().trim() : "";
    }

    /**
     * Valide et applique le payload. Sans cette validation, un champ manquant
     * (ex : solde initial vide) ne remontait qu'a l'insertion SQL (colonnes
     * NOT NULL), avec le message generique de DataIntegrityViolationException
     * ("Impossible de supprimer...") — hors de propos pour une creation.
     */
    private static void applyPayload(Compte account, CompteDTO payload) {
        String name = trimmedName(payload);
        if (name.isEmpty()) {
            throw new IllegalArgumentException("Le nom du compte est obligatoire.");
        }
        LongueurTexte.verifier(name, "Le nom du compte");
        LongueurTexte.verifier(payload.getNotes(), "La note du compte");
        account.setName(name);
        account.setType(payload.getType() != null ? payload.getType() : TypeCompte.CHECKING);
        // Champ "Solde initial" laisse vide : equivalent a un solde de 0.
        BigDecimal initialBalance = Montant.auCentime(payload.getInitialBalance(), "Le solde initial");
        account.setInitialBalance(initialBalance != null ? initialBalance : BigDecimal.ZERO);
        account.setCurrency(normalizeCurrency(payload.getCurrency()));
        account.setNotes(payload.getNotes());
        account.setArchived(payload.isArchived());
    }

    /** Code devise ISO 4217 en majuscules (EUR par defaut si vide), refuse s'il ne fait pas 3 lettres. */
    static String normalizeCurrency(String currency) {
        if (currency == null || currency.isBlank()) return "EUR";
        String code = currency.trim().toUpperCase(Locale.ROOT);
        if (!code.matches("[A-Z]{3}")) {
            throw new IllegalArgumentException("La devise doit être un code à 3 lettres (ex : EUR).");
        }
        return code;
    }

    /**
     * Une suppression JPA du compte emporterait aussi toutes ses transactions
     * (Compte#transactions est configure en cascade ALL/orphanRemoval). On
     * refuse donc la suppression d'un compte utilise : l'utilisateur doit
     * d'abord archiver le compte ou traiter explicitement son historique.
     */
    public void delete(Long id) {
        Compte account = findById(id);
        long transactionCount = transactionRepository.countByAccount_Id(id);
        if (transactionCount > 0) {
            throw new IllegalStateException("Ce compte contient " + transactionCount
                    + " transaction(s). Archivez-le plutôt que de le supprimer afin de conserver votre historique.");
        }
        accountRepository.delete(account);
        log.info("Compte supprime : {} ({})", account.getName(), id);
    }

    /**
     * Solde courant "reel" de chaque compte, pour le tableau de bord = solde
     * initial + somme des transactions deja survenues (date <= aujourd'hui).
     * Une transaction datee dans le futur est seulement prevue : elle n'a pas
     * encore reellement eu lieu et ne doit donc pas encore impacter le solde
     * affiche (voir aussi ServiceRapport, meme principe applique aux
     * statistiques).
     * <p>
     * Deux requetes au total (comptes + sommes groupees par compte) au lieu
     * d'une somme par compte.
     */
    @Transactional(readOnly = true)
    public Map<Long, BigDecimal> allBalances() {
        Map<Long, BigDecimal> movementsByAccountId = transactionRepository
                .sumAmountGroupedByAccountIdAsOf(LocalDate.now(ZoneId.systemDefault()))
                .stream()
                .collect(Collectors.toMap(row -> (Long) row[0], row -> (BigDecimal) row[1]));
        return accountRepository.findAll().stream()
                .collect(Collectors.toMap(Compte::getId, account -> account.getInitialBalance()
                        .add(movementsByAccountId.getOrDefault(account.getId(), BigDecimal.ZERO))));
    }
}
