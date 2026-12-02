package com.homebank.service;

import com.homebank.dto.TiersDTO;
import com.homebank.mapper.MappeurTiers;
import com.homebank.model.Categorie;
import com.homebank.model.Tiers;
import com.homebank.repository.DepotTiers;
import com.homebank.repository.DepotTransaction;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * Verifie la logique de reconnaissance/fusion des tiers (ServiceTiers), qui
 * ne l'etait par aucun test jusqu'ici alors qu'elle conditionne la
 * categorisation automatique a l'import et la fusion (page Tiers).
 */
@ExtendWith(MockitoExtension.class)
class ServiceTiersTest {

    @Mock
    private DepotTiers payeeRepository;
    @Mock
    private ServiceCategorie categoryService;
    @Mock
    private DepotTransaction transactionRepository;

    private ServiceTiers service;

    @BeforeEach
    void setUp() {
        service = new ServiceTiers(payeeRepository, categoryService, new MappeurTiers(), transactionRepository);
    }

    private static Tiers tiers(Long id, String name, String pattern, BigDecimal amount) {
        Tiers p = new Tiers();
        p.setId(id);
        p.setName(name);
        p.setPattern(pattern);
        p.setAmount(amount);
        return p;
    }

    // --- matchPayee : reconnaissance par motif "joker" ---

    @Test
    void merge_refuseUneDemandeSansCibleOuSansSources() {
        List<Long> sources = List.of(1L);
        assertThatThrownBy(() -> service.merge(sources, null, null)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.merge(null, 1L, null)).isInstanceOf(IllegalArgumentException.class);
        verify(payeeRepository, never()).delete(any(Tiers.class));
    }

    @Test
    void create_refuseUnNomVideSansRienEnregistrer() {
        TiersDTO payload = TiersDTO.builder().name("  ").pattern("Carrefour").build();

        assertThatThrownBy(() -> service.create(payload))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("nom");
        verify(payeeRepository, never()).save(any(Tiers.class));
    }

    @Test
    void matchPayee_reconnaitUnMotifSimpleContenuDansLeTexteSansTenirCompteDeLaCasse() {
        Tiers carrefour = tiers(1L, "Carrefour", "Carrefour", null);
        when(payeeRepository.findAll()).thenReturn(List.of(carrefour));

        Optional<Tiers> result = service.matchPayee("CARREFOUR PARIS 12", new BigDecimal("10.00"));

        assertThat(result).contains(carrefour);
    }

    @Test
    void matchPayee_traiteLEspaceInsecableDuReleveCommeUnEspaceOrdinaire() {
        Tiers sgc = tiers(1L, "SGC Tourcoing", "SGC TOURCOING", null);
        when(payeeRepository.findAll()).thenReturn(List.of(sgc));

        assertThat(service.matchPayee("CB SGC\u00A0 TOURCOING 12/03", null)).contains(sgc);
        assertThat(service.matchPayee("CB SGC\u202FTOURCOING", null)).contains(sgc);
    }

    @Test
    void matchPayee_neReconnaitPasUnTexteQuiNeContientPasLeMotif() {
        Tiers carrefour = tiers(1L, "Carrefour", "Carrefour", null);
        when(payeeRepository.findAll()).thenReturn(List.of(carrefour));

        Optional<Tiers> result = service.matchPayee("Monoprix Paris", null);

        assertThat(result).isEmpty();
    }

    @Test
    void matchPayee_motifAvanceAvecJokerAuMilieuExigeLesDeuxMorceauxDansLOrdre() {
        Tiers p = tiers(1L, "Carrefour Paris", "Carrefour*Paris", null);
        when(payeeRepository.findAll()).thenReturn(List.of(p));

        assertThat(service.matchPayee("Carrefour Market Paris 15", null)).contains(p);
        assertThat(service.matchPayee("Carrefour Lyon", null)).isEmpty();
    }

    @Test
    void matchPayee_motifAvecEtoilesEnDebutEtFin_resteUnSimpleContient() {
        Tiers p = tiers(1L, "Carrefour Paris", "*Carrefour*Paris*", null);
        when(payeeRepository.findAll()).thenReturn(List.of(p));

        assertThat(service.matchPayee("CB CARREFOUR MARKET PARIS 15 03/11", null)).contains(p);
        assertThat(service.matchPayee("Paris Carrefour", null)).isEmpty();
    }

    @Test
    void matchPayee_ignoreLaCasseAussiSurLesLettresAccentuees() {
        Tiers p = tiers(1L, "Crèche", "Crèche", null);
        when(payeeRepository.findAll()).thenReturn(List.of(p));

        assertThat(service.matchPayee("PRELEVEMENT CRÈCHE LES PETITS", null)).contains(p);
    }

    @Test
    void matchPayee_plusieursMotifsSepareParPointVirguleFonctionnentEnOu() {
        Tiers p = tiers(1L, "Bailleur", "Bailleur;Loyer", null);
        when(payeeRepository.findAll()).thenReturn(List.of(p));

        assertThat(service.matchPayee("Prelevement Loyer mensuel", null)).contains(p);
        assertThat(service.matchPayee("Virement Bailleur SCI", null)).contains(p);
    }

    @Test
    void matchPayee_prefereLeTiersAuMontantExactAuTiersGeneriqueMaisReplieSurLeGeneriqueSinon() {
        Tiers generique = tiers(1L, "Bouygues", "Bouygues", null);
        Tiers precis = tiers(2L, "Bouygues Mel", "Bouygues", new BigDecimal("10.00"));
        when(payeeRepository.findAll()).thenReturn(List.of(generique, precis));

        assertThat(service.matchPayee("Bouygues Telecom", new BigDecimal("10.00"))).contains(precis);
        assertThat(service.matchPayee("Bouygues Telecom", new BigDecimal("25.00"))).contains(generique);
    }

    @Test
    void findOrRecreate_renvoieLeTiersDOrigineSIlExisteEncore() {
        Tiers origine = tiers(5L, "Bouygues", "Bouygues", null);
        when(payeeRepository.findById(5L)).thenReturn(Optional.of(origine));

        assertThat(service.findOrRecreate(5L, "Bouygues")).isSameAs(origine);
        verify(payeeRepository, never()).save(any());
    }

    @Test
    void findOrRecreate_recreeSousSonNomExactPlutotQueParLesMotifs() {
        // « Rose » reconnaitrait « Fleuriste Rose » par son motif : ce n'est pas le tiers d'origine.
        Tiers rose = tiers(2L, "Rose", "Rose", null);
        when(payeeRepository.findById(7L)).thenReturn(Optional.empty());
        when(payeeRepository.findAll()).thenReturn(new ArrayList<>(List.of(rose)));
        when(payeeRepository.save(any(Tiers.class))).thenAnswer(inv -> inv.getArgument(0));

        Tiers recree = service.findOrRecreate(7L, "Fleuriste Rose");

        assertThat(recree).isNotSameAs(rose);
        assertThat(recree.getName()).isEqualTo("Fleuriste Rose");
    }

    @Test
    void findOrRecreate_sansNomUnTiersDisparuResteIntrouvable() {
        when(payeeRepository.findById(7L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.findOrRecreate(7L, null)).isInstanceOf(NoSuchElementException.class);
    }

    @Test
    void matchPayee_retientLeMotifLePlusPrecisQuelQueSoitLOrdreDesTiers() {
        Tiers court = tiers(1L, "Carrefour", "Carrefour", null);
        Tiers precis = tiers(2L, "Carrefour Market", "Carrefour Market", null);
        Tiers joker = tiers(3L, "Carrefour City", "Carrefour*City", null);

        for (List<Tiers> ordre : List.of(List.of(court, precis, joker), List.of(joker, precis, court))) {
            assertThat(service.matchPayee("CB CARREFOUR MARKET PARIS", null, ordre)).contains(precis);
            // Joker : 13 caracteres hors etoile, contre 9 pour « Carrefour ».
            assertThat(service.matchPayee("CB CARREFOUR LYON CITY", null, ordre)).contains(joker);
            assertThat(service.matchPayee("CB CARREFOUR LYON", null, ordre)).contains(court);
        }
    }

    @Test
    void matchPayee_aPrecisionEgaleRetientLeTiersLePlusAncien() {
        Tiers ancien = tiers(4L, "Amazon", "Amazon", null);
        Tiers recent = tiers(9L, "Amazon FR", "amazon", null);

        assertThat(service.matchPayee("PAYPAL AMAZON", null, List.of(recent, ancien))).contains(ancien);
        assertThat(service.matchPayee("PAYPAL AMAZON", null, List.of(ancien, recent))).contains(ancien);
    }

    @Test
    void matchPayee_entreTiersAuMemeMontantRetientAussiLeMotifLePlusPrecis() {
        Tiers court = tiers(1L, "Free", "Free", new BigDecimal("19.99"));
        Tiers precis = tiers(2L, "Free Mobile", "Free Mobile", new BigDecimal("19.99"));

        assertThat(service.matchPayee("PRLV FREE MOBILE", new BigDecimal("19.99"), List.of(court, precis))).contains(precis);
    }

    // --- resolveOrCreate : creation automatique a l'import ---

    @Test
    void libelleAvecPointVirgule_neCreePasUnMotifTropLarge() {
        when(payeeRepository.save(any(Tiers.class))).thenAnswer(inv -> inv.getArgument(0));

        Tiers created = service.createFromBankLabel("VIR SEPA ACME; REF 2025", new ArrayList<>());

        assertThat(created.getName()).isEqualTo("VIR SEPA ACME; REF 2025");
        assertThat(created.getPattern()).isEqualTo("VIR SEPA ACME* REF 2025");
        assertThat(MotifsTiers.matchesPatternField(created.getPattern(), "VIR SEPA ACME; REF 2025")).isTrue();
        assertThat(MotifsTiers.matchesPatternField(created.getPattern(), "PRELEVEMENT ASSURANCE REF 2025")).isFalse();
    }

    @Test
    void suggestFromBankLabel_commercantAvecPointVirgule_resteUnSeulMotif() {
        assertThat(MotifsTiers.suggestFromBankLabel("ACHAT CB CAFE;BAR 09.08.26 CARTE NUMERO 697").pattern())
                .isEqualTo("ACHAT CB CAFE*BAR");
    }

    @Test
    void create_motifParDefautDUnNomAvecPointVirgule_resteUnSeulMotif() {
        when(payeeRepository.save(any(Tiers.class))).thenAnswer(inv -> inv.getArgument(0));

        TiersDTO created = service.create(TiersDTO.builder().name("Cafe;Bar").pattern(" ").build());

        assertThat(created.getPattern()).isEqualTo("Cafe*Bar");
    }

    @Test
    void create_montantDeReferenceAuCentime() {
        when(payeeRepository.save(any(Tiers.class))).thenAnswer(inv -> inv.getArgument(0));

        TiersDTO created = service.create(TiersDTO.builder().name("Free").amount(new BigDecimal("-19.995")).build());

        assertThat(created.getAmount()).isEqualByComparingTo("20.00");
    }

    @Test
    void deleteIfOrphan_reconnaitUnTiersAutoCreeDontLeLibelleContenaitUnPointVirgule() {
        Tiers ancien = tiers(1L, "CAFE; BAR", "CAFE* BAR", null);
        when(payeeRepository.findById(1L)).thenReturn(Optional.of(ancien));
        when(transactionRepository.existsByPayee(ancien)).thenReturn(false);

        service.deleteIfOrphan(1L);

        verify(payeeRepository).delete(ancien);
    }

    @Test
    void resolveOrCreate_creeUnTiersGeneriqueSansMontantQuandAucunMotifNeCorrespond() {
        when(payeeRepository.findAll()).thenReturn(new ArrayList<>());
        when(payeeRepository.save(any(Tiers.class))).thenAnswer(inv -> {
            Tiers saved = inv.getArgument(0);
            saved.setId(99L);
            return saved;
        });

        Tiers created = service.resolveOrCreate("Le Bistrot", new BigDecimal("38.50"));

        assertThat(created.getName()).isEqualTo("Le Bistrot");
        assertThat(created.getPattern()).isEqualTo("Le Bistrot");
        assertThat(created.getAmount()).isNull();
    }

    @Test
    void resolveOrCreate_reutiliseUnTiersExistantDeMemeNomEtMontantMemeSiSonMotifNeCorrespondPlus() {
        Tiers renomme = tiers(3L, "Vinted", "Un motif totalement different", new BigDecimal("20.00"));
        when(payeeRepository.findAll()).thenReturn(List.of(renomme));

        Tiers result = service.resolveOrCreate("Vinted", new BigDecimal("20.00"));

        assertThat(result).isSameAs(renomme);
        verify(payeeRepository, never()).save(any());
    }

    @Test
    void findExisting_leNomExactPasseAvantLeMotifGeneriqueDUnAutreTiers() {
        Tiers court = tiers(1L, "Carrefour", "Carrefour", null);
        Tiers precis = tiers(2L, "Carrefour Market", "Rayon", null);

        assertThat(service.findExisting("carrefour market", new BigDecimal("-12.00"), List.of(court, precis)))
                .containsSame(precis);
    }

    @Test
    void findExisting_leMotifAvecMontantExactResteprioritaire() {
        Tiers generique = tiers(1L, "Bouygues", "Autre", null);
        Tiers ligneMel = tiers(2L, "Bouygues Mel", "Bouygues", new BigDecimal("10.00"));

        assertThat(service.findExisting("Bouygues", new BigDecimal("-10.00"), List.of(generique, ligneMel)))
                .containsSame(ligneMel);
    }

    @Test
    void resolveOrCreate_texteFaitDeCaracteresDeControle_neCreeRien() {
        assertThat(service.resolveOrCreate("\u0000", BigDecimal.ONE, new ArrayList<>())).isNull();
        verify(payeeRepository, never()).save(any());
    }

    @Test
    void create_motifSansTexte_estRefuse() {
        for (String motif : List.of(";", " ; ", "\u0000")) {
            TiersDTO demande = TiersDTO.builder().name("Nom").pattern(motif).build();
            assertThatThrownBy(() -> service.create(demande))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessageContaining("texte à reconnaître");
        }
    }

    // --- merge : fusion de tiers ---

    @Test
    void merge_reaffecteLesTransactionsEtSupprimeLesTiersSources() {
        Tiers target = tiers(1L, "Cible", "Cible", null);
        Tiers source = tiers(2L, "Source", "Source", null);
        when(payeeRepository.findById(1L)).thenReturn(Optional.of(target));
        when(payeeRepository.findById(2L)).thenReturn(Optional.of(source));
        when(payeeRepository.save(target)).thenReturn(target);

        service.merge(List.of(2L), 1L, null);

        verify(transactionRepository).reassignPayee(source, target);
        verify(payeeRepository).delete(source);
    }

    @Test
    void merge_appliqueLeMotifFourniSansConcatenerCeluiDesSources() {
        Tiers target = tiers(1L, "Cible", "Cible", null);
        Tiers source = tiers(2L, "Source", "MotifSource", null);
        when(payeeRepository.findById(1L)).thenReturn(Optional.of(target));
        when(payeeRepository.findById(2L)).thenReturn(Optional.of(source));
        when(payeeRepository.save(target)).thenReturn(target);

        TiersDTO dto = service.merge(List.of(2L), 1L, "MotifChoisiParLUtilisateur");

        assertThat(target.getPattern()).isEqualTo("MotifChoisiParLUtilisateur");
        assertThat(dto.getPattern()).isEqualTo("MotifChoisiParLUtilisateur");
    }

    @Test
    void merge_laisseLeMotifDeLaCibleInchangeQuandAucunMotifNestFourni() {
        Tiers target = tiers(1L, "Cible", "MotifCibleInitial", null);
        Tiers source = tiers(2L, "Source", "MotifSource", null);
        when(payeeRepository.findById(1L)).thenReturn(Optional.of(target));
        when(payeeRepository.findById(2L)).thenReturn(Optional.of(source));
        when(payeeRepository.save(target)).thenReturn(target);

        service.merge(List.of(2L), 1L, "   ");

        assertThat(target.getPattern()).isEqualTo("MotifCibleInitial");
    }

    @Test
    void merge_completeLaCategorieDeLaCibleAvecCelleDuneSourceSiElleEnEtaitDepourvue() {
        Categorie categorieSource = new Categorie();
        categorieSource.setId(7L);
        Tiers target = tiers(1L, "Cible", "Cible", null);
        Tiers source = tiers(2L, "Source", "Source", null);
        source.setCategory(categorieSource);
        when(payeeRepository.findById(1L)).thenReturn(Optional.of(target));
        when(payeeRepository.findById(2L)).thenReturn(Optional.of(source));
        when(payeeRepository.save(target)).thenReturn(target);

        service.merge(List.of(2L), 1L, null);

        assertThat(target.getCategory()).isEqualTo(categorieSource);
    }

    // --- create / update : validation et normalisation du formulaire ---

    private static Categorie categorie(Long id, String name) {
        Categorie c = new Categorie();
        c.setId(id);
        c.setName(name);
        return c;
    }

    @Test
    void create_nettoieLeNomEtReprendLeNomCommeMotifParDefaut() {
        when(payeeRepository.save(any(Tiers.class))).thenAnswer(inv -> inv.getArgument(0));
        TiersDTO payload = TiersDTO.builder().name("  Boulangerie Paul  ").pattern("  ").amount(new BigDecimal("-4.50")).build();

        TiersDTO created = service.create(payload);

        assertThat(created.getName()).isEqualTo("Boulangerie Paul");
        assertThat(created.getPattern()).isEqualTo("Boulangerie Paul");
        // Montant de reconnaissance stocke en valeur absolue (le signe vient de la transaction).
        assertThat(created.getAmount()).isEqualByComparingTo("4.50");
        assertThat(created.getCategoryId()).isNull();
    }

    @Test
    void create_nettoieChaqueMorceauDUnMotifMultipleSansAjouterDEtoile() {
        when(payeeRepository.save(any(Tiers.class))).thenAnswer(inv -> inv.getArgument(0));
        TiersDTO payload = TiersDTO.builder().name("Carrefour").pattern(" Carrefour ; CRF*Paris ").build();

        assertThat(service.create(payload).getPattern()).isEqualTo("Carrefour;CRF*Paris");
    }

    @Test
    void update_motifVide_conserveLeMotifPersonnaliseExistant() {
        Tiers existing = tiers(7L, "Free", "FREE MOBILE;FREE TELECOM", null);
        when(payeeRepository.findById(7L)).thenReturn(Optional.of(existing));
        when(payeeRepository.save(any(Tiers.class))).thenAnswer(inv -> inv.getArgument(0));
        Categorie internet = categorie(3L, "Internet");
        when(categoryService.findById(3L)).thenReturn(internet);

        TiersDTO updated = service.update(7L, TiersDTO.builder().name("Free").pattern("").categoryId(3L).build());

        assertThat(updated.getPattern()).isEqualTo("FREE MOBILE;FREE TELECOM");
        assertThat(updated.getCategoryId()).isEqualTo(3L);
    }

    // --- delete : suppression manuelle depuis la page Tiers ---

    @Test
    void delete_tiersInutilise_estSupprime() {
        Tiers inutilise = tiers(1L, "Ancien", "Ancien", null);
        when(payeeRepository.findById(1L)).thenReturn(Optional.of(inutilise));
        when(transactionRepository.countByPayee(inutilise)).thenReturn(0L);

        service.delete(1L);

        verify(payeeRepository).delete(inutilise);
    }

    @Test
    void delete_tiersUtilise_estRefuseAvecLeNombreDeTransactions() {
        Tiers utilise = tiers(1L, "EDF", "EDF", null);
        when(payeeRepository.findById(1L)).thenReturn(Optional.of(utilise));
        when(transactionRepository.countByPayee(utilise)).thenReturn(12L);

        assertThatThrownBy(() -> service.delete(1L))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("12 transaction(s)")
                .hasMessageContaining("Fusionnez");
        verify(payeeRepository, never()).delete(any(Tiers.class));
    }

    @Test
    void delete_tiersInexistant_renvoieIntrouvable() {
        when(payeeRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.delete(99L)).isInstanceOf(NoSuchElementException.class);
    }

    // --- deleteIfOrphan : suppression des tiers auto-crees devenus orphelins ---

    @Test
    void deleteIfOrphan_supprimeUnTiersAutoCreeQuiNAPlusDeTransaction() {
        Tiers ancien = tiers(1L, "SUMUP CAFE", "SUMUP CAFE", null);
        when(payeeRepository.findById(1L)).thenReturn(Optional.of(ancien));
        when(transactionRepository.existsByPayee(ancien)).thenReturn(false);

        service.deleteIfOrphan(1L);

        verify(payeeRepository).delete(ancien);
    }

    @Test
    void deleteIfOrphan_gardeUnTiersEncoreUtiliseOuPersonnaliseOuDejaSupprime() {
        Tiers encoreUtilise = tiers(1L, "EDF", "EDF", null);
        when(payeeRepository.findById(1L)).thenReturn(Optional.of(encoreUtilise));
        when(transactionRepository.existsByPayee(encoreUtilise)).thenReturn(true);
        Tiers personnalise = tiers(3L, "Free", "FREE MOBILE", null);
        when(payeeRepository.findById(3L)).thenReturn(Optional.of(personnalise));
        when(payeeRepository.findById(4L)).thenReturn(Optional.empty());

        service.deleteIfOrphan(1L);
        service.deleteIfOrphan(3L);
        service.deleteIfOrphan(4L);

        verify(payeeRepository, never()).delete(any(Tiers.class));
        // Tiers personnalise : jamais supprime, sans meme verifier ses transactions.
        verify(transactionRepository, never()).existsByPayee(personnalise);
    }

    @Test
    void create_refuseUnMotifQuiReconnaitraitToutesLesOperations() {
        for (String motif : List.of("*", "**", "* *", "Carrefour; * ")) {
            TiersDTO payload = TiersDTO.builder().name("Tout").pattern(motif).build();

            assertThatThrownBy(() -> service.create(payload))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessageContaining("toutes les opérations");
        }
        verify(payeeRepository, never()).save(any(Tiers.class));
    }

    @Test
    void merge_refuseUnMotifAttrapeToutAvantToutChangement() {
        List<Long> sources = List.of(1L);
        assertThatThrownBy(() -> service.merge(sources, 2L, "*"))
                .isInstanceOf(IllegalArgumentException.class);

        verify(transactionRepository, never()).reassignPayee(any(), any());
    }

    @Test
    void deleteIfOrphan_gardeUnTiersAutoCreeMaisCompleteParLUtilisateur() {
        Tiers avecCategorie = tiers(1L, "EDF", "EDF", null);
        avecCategorie.setCategory(new Categorie());
        Tiers avecMontant = tiers(2L, "Free", "Free", new BigDecimal("19.99"));
        when(payeeRepository.findById(1L)).thenReturn(Optional.of(avecCategorie));
        when(payeeRepository.findById(2L)).thenReturn(Optional.of(avecMontant));

        service.deleteIfOrphan(1L);
        service.deleteIfOrphan(2L);

        verify(payeeRepository, never()).delete(any(Tiers.class));
    }

    @Test
    void deleteIfOrphan_supprimeAussiUnTiersCreeDepuisUnLibelleBancaire() {
        Tiers ancien = tiers(1L, "SumUp DOMOUS", "ACHAT CB SumUp DOMOUS", null);
        when(payeeRepository.findById(1L)).thenReturn(Optional.of(ancien));
        when(transactionRepository.existsByPayee(ancien)).thenReturn(false);

        service.deleteIfOrphan(1L);

        verify(payeeRepository).delete(ancien);
    }

    @Test
    void deleteOrphans_neSupprimeQueLesTiersAutoCreesSansTransaction() {
        Tiers orphelin = tiers(1L, "SUMUP CAFE", "SUMUP CAFE", null);
        Tiers encoreUtilise = tiers(2L, "EDF", "EDF", null);
        Tiers personnalise = tiers(3L, "Free", "FREE MOBILE", null);
        List<Long> ids = List.of(1L, 2L, 3L, 4L);
        when(payeeRepository.findAllById(ids)).thenReturn(List.of(orphelin, encoreUtilise, personnalise));
        when(transactionRepository.findPayeeIdsInUse(List.of(1L, 2L))).thenReturn(List.of(2L));

        service.deleteOrphans(ids);

        verify(payeeRepository).deleteAllByIdInBatch(List.of(1L));
    }

    @Test
    void deleteOrphans_sansOrphelin_neSupprimeRien() {
        Tiers encoreUtilise = tiers(2L, "EDF", "EDF", null);
        when(payeeRepository.findAllById(List.of(2L))).thenReturn(List.of(encoreUtilise));
        when(transactionRepository.findPayeeIdsInUse(List.of(2L))).thenReturn(List.of(2L));

        service.deleteOrphans(List.of(2L));

        verify(payeeRepository, never()).deleteAllByIdInBatch(any());
    }

    // --- suggestFromBankLabel : tiers cree a l'import depuis un libelle bancaire ---

    @Test
    void suggestFromBankLabel_retireDateCarteEtMontantDuLibelle() {
        assertThat(MotifsTiers.suggestFromBankLabel("ACHAT CB SumUp   DOMOUS 09.08.26 CARTE NUMERO     697"))
                .isEqualTo(new MotifsTiers.TiersSuggere("SumUp DOMOUS", "ACHAT CB SumUp DOMOUS"));
        assertThat(MotifsTiers.suggestFromBankLabel("ACHAT CB SARL DU PARC 20.09.25, CARTE NUMERO 697"))
                .isEqualTo(new MotifsTiers.TiersSuggere("SARL DU PARC", "ACHAT CB SARL DU PARC"));
        assertThat(MotifsTiers.suggestFromBankLabel("ACHAT CB UBER    EATS   03.11.26 EUR  37,43 CARTE NO  697"))
                .isEqualTo(new MotifsTiers.TiersSuggere("UBER EATS", "ACHAT CB UBER EATS"));
        assertThat(MotifsTiers.suggestFromBankLabel("CREDIT CARTE BANCAIRE Steam Purchase  03.11.26 CARTE NUMERO 697"))
                .isEqualTo(new MotifsTiers.TiersSuggere("Steam Purchase", "CREDIT CARTE BANCAIRE Steam Purchase"));
        assertThat(MotifsTiers.suggestFromBankLabel("PRELEVEMENT DE Bouygues Telecom REF : PAGP0110 06xxxxx675"))
                .isEqualTo(new MotifsTiers.TiersSuggere("Bouygues Telecom", "PRELEVEMENT DE Bouygues Telecom"));
    }

    @Test
    void suggestFromBankLabel_libelleDUneAutreForme_gardeLeTexteTelQuel() {
        assertThat(MotifsTiers.suggestFromBankLabel("Vinted"))
                .isEqualTo(new MotifsTiers.TiersSuggere("Vinted", "Vinted"));
        assertThat(MotifsTiers.suggestFromBankLabel("VIREMENT INSTANTANE A KELLY Cadeau"))
                .isEqualTo(new MotifsTiers.TiersSuggere("VIREMENT INSTANTANE A KELLY Cadeau", "VIREMENT INSTANTANE A KELLY Cadeau"));
    }

    @Test
    void createFromBankLabel_leTiersCreeReconnaitLesAchatsSuivantsChezLeMemeCommercant() {
        when(payeeRepository.save(any(Tiers.class))).thenAnswer(inv -> inv.getArgument(0));
        List<Tiers> known = new ArrayList<>();

        Tiers cree = service.createFromBankLabel("ACHAT CB ALCEL          08.11.26 CARTE NUMERO 697", known);

        assertThat(cree.getName()).isEqualTo("ALCEL");
        assertThat(service.findExisting("ACHAT CB ALCEL          17.10.26 CARTE NUMERO 697", new BigDecimal("-12.00"), known))
                .contains(cree);
    }

    @Test
    void createFromBankLabel_memeCommercantSousUnAutrePrefixe_reutiliseLeTiersEtAjouteLeMotif() {
        // Achat puis remboursement : chaque prefixe bancaire creait son propre tiers « ALCEL ».
        when(payeeRepository.save(any(Tiers.class))).thenAnswer(inv -> inv.getArgument(0));
        List<Tiers> known = new ArrayList<>();
        Tiers achat = service.createFromBankLabel("ACHAT CB ALCEL 08.11.26 CARTE NUMERO 697", known);
        achat.setId(1L);

        Tiers remboursement = service.createFromBankLabel("CREDIT CARTE BANCAIRE ALCEL 10.11.26 CARTE NUMERO 697", known);

        assertThat(remboursement).isSameAs(achat);
        assertThat(known).hasSize(1);
        assertThat(achat.getPattern()).isEqualTo("ACHAT CB ALCEL;CREDIT CARTE BANCAIRE ALCEL");
        assertThat(service.findExisting("CREDIT CARTE BANCAIRE ALCEL 21.11.26 CARTE NUMERO 697", new BigDecimal("5.00"), known))
                .contains(achat);
        // Toujours « genere automatiquement » : le nettoyage des orphelins le traite encore.
        assertThat(MotifsTiers.isAutoCreatedState(achat)).isTrue();
    }

    @Test
    void createFromBankLabel_homonymeAvecMontant_neLeReutilisePas() {
        // Un tiers lie a un montant ne reconnait que ce montant : en creer un generique reste juste.
        when(payeeRepository.save(any(Tiers.class))).thenAnswer(inv -> inv.getArgument(0));
        List<Tiers> known = new ArrayList<>(List.of(tiers(1L, "ALCEL", "ACHAT CB ALCEL", new BigDecimal("10.00"))));

        Tiers cree = service.createFromBankLabel("CREDIT CARTE BANCAIRE ALCEL 10.11.26 CARTE NUMERO 697", known);

        assertThat(cree.getId()).isNull();
        assertThat(known).hasSize(2);
    }

    @Test
    void isAutoCreatedState_motifRetoucheParmiPlusieursPrefixes_nEstPlusAutoCree() {
        assertThat(MotifsTiers.isAutoCreatedState(tiers(1L, "ALCEL", "ACHAT CB ALCEL;PRELEVEMENT DE ALCEL", null))).isTrue();
        assertThat(MotifsTiers.isAutoCreatedState(tiers(1L, "ALCEL", "ACHAT CB ALCEL;ALCEL PARIS", null))).isFalse();
    }

    // --- Homonymes : un seul tiers par nom et par montant ---

    @Test
    void create_refuseUnHomonymeDeMemeMontant() {
        when(payeeRepository.findByNameIgnoreCase("Carrefour")).thenReturn(List.of(tiers(1L, "CARREFOUR", "CARREFOUR", null)));
        TiersDTO payload = TiersDTO.builder().name("Carrefour").build();

        assertThatThrownBy(() -> service.create(payload))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("existe déjà");
        verify(payeeRepository, never()).save(any(Tiers.class));
    }

    @Test
    void create_accepteUnHomonymeDeMontantDifferent() {
        when(payeeRepository.findByNameIgnoreCase("Bouygues")).thenReturn(List.of(tiers(1L, "Bouygues", "Bouygues", new BigDecimal("10.00"))));
        when(payeeRepository.save(any(Tiers.class))).thenAnswer(inv -> inv.getArgument(0));

        TiersDTO cree = service.create(TiersDTO.builder().name("Bouygues").amount(new BigDecimal("20.00")).build());

        assertThat(cree.getAmount()).isEqualByComparingTo("20.00");
    }

    @Test
    void create_enRestauration_accepteUnHomonyme() {
        // Annuler la fusion de deux homonymes doit les rendre tous les deux.
        when(payeeRepository.save(any(Tiers.class))).thenAnswer(inv -> inv.getArgument(0));

        service.create(TiersDTO.builder().name("Carrefour").build(), true);

        verify(payeeRepository, never()).findByNameIgnoreCase(any());
        verify(payeeRepository).save(any(Tiers.class));
    }

    @Test
    void update_renommageVersUnNomPris_estRefuse() {
        when(payeeRepository.findById(2L)).thenReturn(Optional.of(tiers(2L, "Carrefour Market", "Carrefour Market", null)));
        when(payeeRepository.findByNameIgnoreCase("Carrefour")).thenReturn(List.of(tiers(1L, "Carrefour", "Carrefour", null)));
        TiersDTO payload = TiersDTO.builder().name("Carrefour").build();

        assertThatThrownBy(() -> service.update(2L, payload))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("fusionnez");
        verify(payeeRepository, never()).save(any(Tiers.class));
    }

    @Test
    void update_homonymeDejaEnBase_resteModifiableSansChangerDeNom() {
        when(payeeRepository.findById(2L)).thenReturn(Optional.of(tiers(2L, "Carrefour", "Carrefour", null)));
        when(payeeRepository.save(any(Tiers.class))).thenAnswer(inv -> inv.getArgument(0));

        service.update(2L, TiersDTO.builder().name("Carrefour").pattern("Carrefour;CRF").build());

        verify(payeeRepository, never()).findByNameIgnoreCase(any());
    }

    // --- autoCategorize : categorisation automatique en masse (page Tiers) ---

    @Test
    void normalizeWhitespaceDonneLeMemeResultatQueLExpressionReguliere() {
        // Reference : l'expression complete, sans le raccourci isWhitespaceNormalized.
        java.util.regex.Pattern reference = java.util.regex.Pattern.compile("[\\s\\u00A0\\u2007\\u202F]+");
        List<String> samples = List.of(
                "", " ", "Carrefour", "SGC TOURCOING", "SGC  TOURCOING", " Carrefour", "Carrefour ",
                "CB\tSGC", "CB\u00A0SGC", "CB\u202FSGC", "CB\u2007SGC", "a\nb", "\u0001x", "x\u0001",
                "a\u0001b", "Café du coin", "PRLV SEPA EDF 12/03");
        for (String sample : samples) {
            String expected = reference.matcher(sample).replaceAll(" ").trim();
            assertThat(MotifsTiers.normalizeWhitespace(sample)).as("« %s »", sample).isEqualTo(expected);
        }
        assertThat(MotifsTiers.normalizeWhitespace(null)).isNull();
    }

    // --- findOrCreateByExactName : tiers d'une transaction restauree ---

    @Test
    void findOrCreateByExactName_neRattachePasAUnTiersDontLeMotifContientLeNom() {
        Tiers rose = tiers(1L, "Rose", "Rose", null);
        when(payeeRepository.save(any(Tiers.class))).thenAnswer(inv -> {
            Tiers t = inv.getArgument(0);
            t.setId(2L);
            return t;
        });
        List<Tiers> known = new ArrayList<>(List.of(rose));

        Tiers result = service.findOrCreateByExactName(" Fleuriste Rose ", known);

        assertThat(result.getId()).isEqualTo(2L);
        assertThat(result.getName()).isEqualTo("Fleuriste Rose");
        assertThat(result.getPattern()).isEqualTo("Fleuriste Rose");
        assertThat(result.getAmount()).isNull();
        assertThat(known).contains(result);
    }

    @Test
    void findOrCreateByExactName_reutiliseLeTiersGeneriqueDeMemeNom() {
        Tiers avecMontant = tiers(1L, "Bouygues", "Bouygues", new BigDecimal("29.99"));
        Tiers generique = tiers(2L, "bouygues", "bouygues", null);

        Tiers result = service.findOrCreateByExactName("Bouygues", new ArrayList<>(List.of(avecMontant, generique)));

        assertThat(result).isSameAs(generique);
        verify(payeeRepository, never()).save(any());
    }
}
