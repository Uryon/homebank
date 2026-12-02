package com.homebank.service;

import com.homebank.dto.CategorieDTO;
import com.homebank.mapper.MappeurCategorie;
import com.homebank.model.Categorie;
import com.homebank.model.Categorie.TypeCategorie;
import com.homebank.repository.DepotCategorie;
import com.homebank.repository.DepotTiers;
import com.homebank.repository.DepotTransaction;
import com.homebank.utils.LongueurTexte;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/**
 * Verifie ServiceCategorie, qui n'etait couvert par aucun test jusqu'ici :
 * la regle "une sous-categorie suit toujours le type de son parent", la
 * fusion (reaffectation transactions/tiers/enfants), et la resolution
 * hierarchique "Parent:Enfant" utilisee a l'import.
 */
@ExtendWith(MockitoExtension.class)
class ServiceCategorieTest {

    @Mock
    private DepotCategorie categoryRepository;
    @Mock
    private DepotTransaction transactionRepository;
    @Mock
    private DepotTiers payeeRepository;

    private ServiceCategorie service;

    @BeforeEach
    void setUp() {
        service = new ServiceCategorie(categoryRepository, transactionRepository, payeeRepository, new MappeurCategorie());
        // save() renvoie l'entite telle que passee, comme le ferait Hibernate pour une entite deja porteuse de son etat.
        // lenient() : ce stub n'est pas utilise par les tests qui ne sauvegardent rien (ex : chemins en erreur).
        lenient().when(categoryRepository.save(any(Categorie.class))).thenAnswer(inv -> inv.getArgument(0));
        // Par defaut aucune categorie principale ne porte le nom cherche.
        lenient().when(categoryRepository.findByNameIgnoreCaseAndParentIsNull(any())).thenReturn(Optional.empty());
    }

    private static Categorie categorie(Long id, String name, TypeCategorie type, Categorie parent) {
        Categorie c = new Categorie();
        c.setId(id);
        c.setName(name);
        c.setType(type);
        c.setParent(parent);
        return c;
    }

    // --- create : heritage du type par la sous-categorie ---

    @Test
    void create_avecParent_ignoreLeTypeDuPayloadEtReprendCeluiDuParent() {
        Categorie parent = categorie(1L, "Alimentation", TypeCategorie.EXPENSE, null);
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(parent));
        CategorieDTO payload = CategorieDTO.builder().name("Restaurant").parentId(1L).type(TypeCategorie.INCOME).build();

        CategorieDTO result = service.create(payload);

        assertThat(result.getParentId()).isEqualTo(parent.getId());
        assertThat(result.getType()).isEqualTo(TypeCategorie.EXPENSE);
    }

    @Test
    void create_sansParent_utiliseLeTypeDuPayload() {
        CategorieDTO payload = CategorieDTO.builder().name("Salaire").type(TypeCategorie.INCOME).build();

        CategorieDTO result = service.create(payload);

        assertThat(result.getParentId()).isNull();
        assertThat(result.getType()).isEqualTo(TypeCategorie.INCOME);
    }

    // --- update ---

    @Test
    void update_versSonPropreId_leveUneIllegalArgumentException() {
        Categorie existing = categorie(1L, "Loisirs", TypeCategorie.EXPENSE, null);
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(existing));
        CategorieDTO payload = CategorieDTO.builder().name("Loisirs").parentId(1L).build();

        assertThatThrownBy(() -> service.update(1L, payload)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void update_categorieRacineDontLeTypeChange_repercuteLeNouveauTypeSurSesSousCategories() {
        Categorie existing = categorie(1L, "Alimentation", TypeCategorie.EXPENSE, null);
        Categorie child = categorie(2L, "Restaurant", TypeCategorie.EXPENSE, existing);
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(existing));
        when(categoryRepository.findByParent(existing)).thenReturn(List.of(child));
        CategorieDTO payload = CategorieDTO.builder().name("Alimentation").type(TypeCategorie.BOTH).build();

        service.update(1L, payload);

        assertThat(child.getType()).isEqualTo(TypeCategorie.BOTH);
        verify(categoryRepository).saveAll(List.of(child));
    }

    @Test
    void update_versUnNouveauParent_suitLeTypeDuParentQuelQueSoitLeTypeDuPayload() {
        Categorie existing = categorie(1L, "Restaurant", TypeCategorie.EXPENSE, null);
        Categorie newParent = categorie(2L, "Loisirs", TypeCategorie.BOTH, null);
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(existing));
        when(categoryRepository.findById(2L)).thenReturn(Optional.of(newParent));
        when(categoryRepository.findByParent(existing)).thenReturn(List.of());
        CategorieDTO payload = CategorieDTO.builder().name("Restaurant").parentId(2L).type(TypeCategorie.INCOME).build();

        CategorieDTO result = service.update(1L, payload);

        assertThat(result.getParentId()).isEqualTo(newParent.getId());
        assertThat(result.getType()).isEqualTo(TypeCategorie.BOTH);
    }

    /** Une boucle (A sous B, B sous A) rendrait l'arbre des catégories infini. */
    @Test
    void update_sousUneDeSesPropresSousCategories_refuseSansRienModifier() {
        Categorie existing = categorie(1L, "Alimentation", TypeCategorie.EXPENSE, null);
        Categorie enfant = categorie(2L, "Restaurant", TypeCategorie.EXPENSE, existing);
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(existing));
        when(categoryRepository.findById(2L)).thenReturn(Optional.of(enfant));
        CategorieDTO payload = CategorieDTO.builder().name("Alimentation").parentId(2L).build();

        assertThatThrownBy(() -> service.update(1L, payload))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Une catégorie ne peut pas être déplacée sous l'une de ses propres sous-catégories.");
        assertThat(existing.getParent()).isNull();
        verify(categoryRepository, never()).save(any());
    }

    @Test
    void toggleHidden_basculeDansLesDeuxSensSansToucherAuLissageAnnuel() {
        Categorie c = categorie(1L, "Ancien abonnement", TypeCategorie.EXPENSE, null);
        c.setAnnualized(true);
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(c));

        assertThat(service.toggleHidden(1L).isHidden()).isTrue();
        assertThat(c.isAnnualized()).isTrue();
        assertThat(service.toggleHidden(1L).isHidden()).isFalse();
    }

    @Test
    void toggleAnnualized_basculeDansLesDeuxSensSansToucherAuMasquage() {
        Categorie c = categorie(1L, "Taxe foncière", TypeCategorie.EXPENSE, null);
        c.setHidden(true);
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(c));

        assertThat(service.toggleAnnualized(1L).isAnnualized()).isTrue();
        assertThat(c.isHidden()).isTrue();
        assertThat(service.toggleAnnualized(1L).isAnnualized()).isFalse();
    }

    @Test
    void update_categorieAvecSousCategories_neDevientPasUneSousCategorie() {
        Categorie existing = categorie(1L, "Restaurant", TypeCategorie.EXPENSE, null);
        Categorie enfant = categorie(3L, "Fast-food", TypeCategorie.EXPENSE, existing);
        Categorie newParent = categorie(2L, "Loisirs", TypeCategorie.BOTH, null);
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(existing));
        when(categoryRepository.findById(2L)).thenReturn(Optional.of(newParent));
        when(categoryRepository.findByParent(existing)).thenReturn(List.of(enfant));
        CategorieDTO payload = CategorieDTO.builder().name("Restaurant").parentId(2L).build();

        assertThatThrownBy(() -> service.update(1L, payload))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("contient des sous-catégories");
        assertThat(existing.getParent()).isNull();
    }

    @Test
    void update_versUnNomDejaPris_refuseSansModifierLaCategorie() {
        Categorie existing = categorie(1L, "Courses", TypeCategorie.EXPENSE, null);
        Categorie homonyme = categorie(2L, "Loisirs", TypeCategorie.EXPENSE, null);
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(existing));
        when(categoryRepository.findByNameIgnoreCaseAndParentIsNull("Loisirs")).thenReturn(Optional.of(homonyme));
        CategorieDTO payload = CategorieDTO.builder().name("Loisirs").type(TypeCategorie.EXPENSE).build();

        assertThatThrownBy(() -> service.update(1L, payload)).isInstanceOf(IllegalArgumentException.class);
        assertThat(existing.getName()).isEqualTo("Courses");
    }

    @Test
    void create_sousUneSousCategorie_estRefuse() {
        Categorie racine = categorie(1L, "Loisirs", TypeCategorie.EXPENSE, null);
        Categorie sous = categorie(2L, "Sport", TypeCategorie.EXPENSE, racine);
        when(categoryRepository.findById(2L)).thenReturn(Optional.of(sous));
        CategorieDTO payload = CategorieDTO.builder().name("Tennis").parentId(2L).build();

        assertThatThrownBy(() -> service.create(payload))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("ne peut pas contenir");
    }

    @Test
    void update_categorieDejaAuTroisiemeNiveau_resteModifiableSousSonParent() {
        Categorie racine = categorie(1L, "Loisirs", TypeCategorie.EXPENSE, null);
        Categorie sous = categorie(2L, "Sport", TypeCategorie.EXPENSE, racine);
        Categorie ancienne = categorie(3L, "Tennis", TypeCategorie.EXPENSE, sous);
        when(categoryRepository.findById(3L)).thenReturn(Optional.of(ancienne));
        when(categoryRepository.findById(2L)).thenReturn(Optional.of(sous));

        CategorieDTO result = service.update(3L, CategorieDTO.builder().name("Padel").parentId(2L).build());

        assertThat(result.getName()).isEqualTo("Padel");
    }

    @Test
    void merge_sourceAvecEnfantsDansUneSousCategorie_estRefuseeSansRienDeplacer() {
        Categorie racine = categorie(1L, "Loisirs", TypeCategorie.EXPENSE, null);
        Categorie cible = categorie(2L, "Sport", TypeCategorie.EXPENSE, racine);
        Categorie source = categorie(3L, "Courses", TypeCategorie.EXPENSE, null);
        Categorie enfant = categorie(4L, "Bio", TypeCategorie.EXPENSE, source);
        when(categoryRepository.findById(2L)).thenReturn(Optional.of(cible));
        when(categoryRepository.findById(3L)).thenReturn(Optional.of(source));
        when(categoryRepository.findByParent(source)).thenReturn(List.of(enfant));

        List<Long> sousCategorie = List.of(3L);
        assertThatThrownBy(() -> service.merge(sousCategorie, 2L)).isInstanceOf(IllegalArgumentException.class);

        verifyNoInteractions(transactionRepository, payeeRepository);
        assertThat(enfant.getParent()).isEqualTo(source);
    }

    // --- delete ---

    @Test
    void delete_detacheDabordLesTiersQuiLavaientCommeCategorieParDefautPuisSupprimeLaCategorie() {
        Categorie category = categorie(1L, "Frais bancaires", TypeCategorie.EXPENSE, null);
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(category));

        service.delete(1L);

        verify(payeeRepository).clearCategory(category);
        verify(categoryRepository).delete(category);
    }

    @Test
    void delete_detacheAussiLesTiersDesSousCategoriesSupprimeesEnCascade() {
        Categorie root = categorie(1L, "Loisirs", TypeCategorie.EXPENSE, null);
        Categorie child = categorie(2L, "Cinema", TypeCategorie.EXPENSE, root);
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(root));
        when(categoryRepository.findByParent(root)).thenReturn(List.of(child));

        service.delete(1L);

        verify(payeeRepository).clearCategory(root);
        verify(payeeRepository).clearCategory(child);
        verify(categoryRepository).delete(root);
    }

    @Test
    void delete_categorieUtiliseeParUneSousCategorie_estRefuseeSansRienModifier() {
        Categorie root = categorie(1L, "Loisirs", TypeCategorie.EXPENSE, null);
        Categorie child = categorie(2L, "Cinema", TypeCategorie.EXPENSE, root);
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(root));
        when(categoryRepository.findByParent(root)).thenReturn(List.of(child));
        when(transactionRepository.countByCategoryIn(List.of(root, child))).thenReturn(7L);

        assertThatThrownBy(() -> service.delete(1L))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("sous-catégories")
                .hasMessageContaining("7 transaction(s)")
                .hasMessageContaining("Fusionnez");
        verifyNoInteractions(payeeRepository);
        verify(categoryRepository, never()).delete(any(Categorie.class));
    }

    // --- validation ---

    @Test
    void merge_refuseUneDemandeSansCibleOuSansSources() {
        List<Long> sources = List.of(1L);
        assertThatThrownBy(() -> service.merge(sources, null)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.merge(null, 1L)).isInstanceOf(IllegalArgumentException.class);
        verify(categoryRepository, never()).delete(any(Categorie.class));
    }

    @Test
    void create_refuseUnNomVide() {
        CategorieDTO payload = CategorieDTO.builder().name("  ").type(TypeCategorie.EXPENSE).build();

        assertThatThrownBy(() -> service.create(payload)).isInstanceOf(IllegalArgumentException.class);
        verify(categoryRepository, never()).save(any(Categorie.class));
    }

    @Test
    void create_refuseUneIconeTropLongueEtIgnoreUneIconeVide() {
        CategorieDTO tropLongue = CategorieDTO.builder().name("Divers").type(TypeCategorie.EXPENSE).icon("x".repeat(300)).build();
        assertThatThrownBy(() -> service.create(tropLongue))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("L'icône de la catégorie ne peut pas dépasser 255 caractères");
        verify(categoryRepository, never()).save(any(Categorie.class));

        when(categoryRepository.save(any(Categorie.class))).thenAnswer(inv -> inv.getArgument(0));
        CategorieDTO sansIcone = service.create(CategorieDTO.builder().name("Divers").type(TypeCategorie.EXPENSE).icon("  ").build());
        assertThat(sansIcone.getIcon()).isNull();
    }

    @Test
    void create_refuseUneRacineSansType() {
        CategorieDTO payload = CategorieDTO.builder().name("Divers").build();

        assertThatThrownBy(() -> service.create(payload)).isInstanceOf(IllegalArgumentException.class);
    }

    // --- merge ---

    @Test
    void merge_reaffecteTransactionsTiersEtEnfantsPuisSupprimeLaCategorieSource() {
        Categorie target = categorie(1L, "Alimentation", TypeCategorie.EXPENSE, null);
        Categorie source = categorie(2L, "Courses", TypeCategorie.EXPENSE, null);
        Categorie child = categorie(3L, "Supermarche", TypeCategorie.EXPENSE, source);
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(target));
        when(categoryRepository.findById(2L)).thenReturn(Optional.of(source));
        when(categoryRepository.findByParent(source)).thenReturn(List.of(child));

        CategorieDTO result = service.merge(List.of(2L), 1L);

        assertThat(result.getId()).isEqualTo(target.getId());
        verify(transactionRepository).reassignCategory(source, target);
        verify(payeeRepository).reassignCategory(source, target);
        assertThat(child.getParent()).isEqualTo(target);
        assertThat(child.getType()).isEqualTo(target.getType());
        verify(categoryRepository).delete(source);
    }

    @Test
    void merge_repercuteAussiLeTypeSurLesPetitsEnfantsDesEnfantsReparentes() {
        // "Supermarche" (enfant de la source) a elle-meme une sous-categorie
        // ("Bio") : la fusion doit aussi la retyper, pas seulement "Supermarche".
        Categorie target = categorie(1L, "Alimentation", TypeCategorie.INCOME, null);
        Categorie source = categorie(2L, "Courses", TypeCategorie.EXPENSE, null);
        Categorie child = categorie(3L, "Supermarche", TypeCategorie.EXPENSE, source);
        Categorie grandchild = categorie(4L, "Bio", TypeCategorie.EXPENSE, child);
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(target));
        when(categoryRepository.findById(2L)).thenReturn(Optional.of(source));
        when(categoryRepository.findByParent(source)).thenReturn(List.of(child));
        when(categoryRepository.findByParent(child)).thenReturn(List.of(grandchild));
        when(categoryRepository.findByParent(grandchild)).thenReturn(List.of());

        service.merge(List.of(2L), 1L);

        assertThat(grandchild.getType()).isEqualTo(TypeCategorie.INCOME);
    }

    @Test
    void merge_ciblePetiteFilleDeLaSource_rejeteeAvantDeCreerUnCycle() {
        // Fusionner "Restaurant" (source) dans "Restaurant:Fast-food" (target, enfant de source)
        // creerait un cycle parent/enfant (target deviendrait son propre parent) : doit etre rejete.
        Categorie source = categorie(1L, "Restaurant", TypeCategorie.EXPENSE, null);
        Categorie target = categorie(2L, "Fast-food", TypeCategorie.EXPENSE, source);
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(source));
        when(categoryRepository.findById(2L)).thenReturn(Optional.of(target));

        List<Long> racineAvecEnfants = List.of(1L);
        assertThatThrownBy(() -> service.merge(racineAvecEnfants, 2L))
                .isInstanceOf(IllegalArgumentException.class);

        verifyNoInteractions(transactionRepository, payeeRepository);
        verify(categoryRepository, never()).delete(any());
    }

    @Test
    void merge_ignoreLidNulleEtLidIdentiqueALaCibleSansLesTraiterCommeSource() {
        Categorie target = categorie(1L, "Alimentation", TypeCategorie.EXPENSE, null);
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(target));

        service.merge(Arrays.asList(1L, null), 1L);

        verifyNoInteractions(transactionRepository, payeeRepository);
        verify(categoryRepository, never()).delete(any());
    }

    // --- findOrCreateByName ---

    @Test
    void findOrCreateByName_nomAvecDeuxPointsDUneCategoriePrincipale_laRetrouve() {
        Categorie existante = categorie(1L, "Auto:Moto", TypeCategorie.EXPENSE, null);
        when(categoryRepository.findByNameIgnoreCaseAndParentIsNull("Auto:Moto")).thenReturn(Optional.of(existante));

        assertThat(service.findOrCreateByName("Auto:Moto")).isSameAs(existante);
        verify(categoryRepository, never()).save(any());
    }

    @Test
    void findOrCreateByName_blancOuNull_renvoieNullSansAccederAuDepot() {
        assertThat(service.findOrCreateByName(null)).isNull();
        assertThat(service.findOrCreateByName("   ")).isNull();
        verifyNoInteractions(categoryRepository);
    }

    @Test
    void findOrCreateByName_nomRacineExistant_renvoieLaCategorieExistanteSansEnCreer() {
        Categorie existing = categorie(1L, "Alimentation", TypeCategorie.EXPENSE, null);
        when(categoryRepository.findByNameIgnoreCaseAndParentIsNull("Alimentation")).thenReturn(Optional.of(existing));

        Categorie result = service.findOrCreateByName("Alimentation");

        assertThat(result).isEqualTo(existing);
        verify(categoryRepository, never()).save(any());
    }

    @Test
    void findOrCreateByName_nomRacineInconnu_creeUneNouvelleCategorie() {
        when(categoryRepository.findByNameIgnoreCaseAndParentIsNull("Loisirs")).thenReturn(Optional.empty());

        Categorie result = service.findOrCreateByName("Loisirs");

        assertThat(result.getName()).isEqualTo("Loisirs");
        assertThat(result.getType()).isEqualTo(TypeCategorie.EXPENSE);
        verify(categoryRepository).save(result);
    }

    @Test
    void findOrCreateByName_nomTropLong_estTronqueAvantLaRecherche() {
        // Nom lu dans un releve : tronque comme le tiers et le memo, au lieu de
        // faire echouer la ligne sur la taille de la colonne (255).
        String tronque = "C".repeat(LongueurTexte.MAX);
        when(categoryRepository.findByNameIgnoreCaseAndParentIsNull(tronque)).thenReturn(Optional.empty());

        Categorie result = service.findOrCreateByName(tronque + "xxxxx");

        assertThat(result.getName()).isEqualTo(tronque);
        verify(categoryRepository).save(result);
    }

    @Test
    void findOrCreateByName_sousCategorieTropLongue_estTronquee() {
        Categorie parent = categorie(1L, "Maison", TypeCategorie.EXPENSE, null);
        String tronque = "S".repeat(LongueurTexte.MAX);
        when(categoryRepository.findByNameIgnoreCaseAndParentIsNull("Maison:" + tronque + "xx")).thenReturn(Optional.empty());
        when(categoryRepository.findByNameIgnoreCaseAndParentIsNull("Maison")).thenReturn(Optional.of(parent));
        when(categoryRepository.findByNameIgnoreCaseAndParent(tronque, parent)).thenReturn(Optional.empty());

        Categorie result = service.findOrCreateByName("Maison:" + tronque + "xx");

        assertThat(result.getName()).isEqualTo(tronque);
        assertThat(result.getParent()).isSameAs(parent);
    }

    @Test
    void findOrCreateByName_nomRacineInconnuAvecMontantPositif_creeUneCategorieDeTypeRevenu() {
        when(categoryRepository.findByNameIgnoreCaseAndParentIsNull("Salaire")).thenReturn(Optional.empty());

        Categorie result = service.findOrCreateByName("Salaire", new BigDecimal("1500.00"));

        assertThat(result.getType()).isEqualTo(TypeCategorie.INCOME);
    }

    @Test
    void findOrCreateByName_nomRacineInconnuAvecMontantNegatif_creeUneCategorieDeTypeDepense() {
        when(categoryRepository.findByNameIgnoreCaseAndParentIsNull("Loisirs")).thenReturn(Optional.empty());

        Categorie result = service.findOrCreateByName("Loisirs", new BigDecimal("-20.00"));

        assertThat(result.getType()).isEqualTo(TypeCategorie.EXPENSE);
    }

    @Test
    void findOrCreateByName_nomRacineExistantAvecMontantPositif_neModifiePasLeTypeDeLaCategorieExistante() {
        Categorie existing = categorie(9L, "Loisirs", TypeCategorie.EXPENSE, null);
        when(categoryRepository.findByNameIgnoreCaseAndParentIsNull("Loisirs")).thenReturn(Optional.of(existing));

        Categorie result = service.findOrCreateByName("Loisirs", new BigDecimal("50.00"));

        assertThat(result.getType()).isEqualTo(TypeCategorie.EXPENSE);
        verify(categoryRepository, never()).save(any());
    }

    @Test
    void findOrCreateByName_formatParentEnfant_creeLeParentSiAbsentPuisLEnfantSousLuiEtHeriteSonType() {
        when(categoryRepository.findByNameIgnoreCaseAndParentIsNull("Alimentation")).thenReturn(Optional.empty());
        when(categoryRepository.findByNameIgnoreCaseAndParent(eq("Restaurant"), any())).thenReturn(Optional.empty());

        Categorie result = service.findOrCreateByName("Alimentation:Restaurant");

        assertThat(result.getName()).isEqualTo("Restaurant");
        assertThat(result.getParent()).isNotNull();
        assertThat(result.getParent().getName()).isEqualTo("Alimentation");
        assertThat(result.getType()).isEqualTo(result.getParent().getType());
        verify(categoryRepository, times(2)).save(any());
    }

    @Test
    void findOrCreateByName_formatParentEnfantDejaExistant_renvoieLEnfantExistantSansEnCreerUnNouveau() {
        Categorie parent = categorie(1L, "Alimentation", TypeCategorie.EXPENSE, null);
        Categorie child = categorie(2L, "Restaurant", TypeCategorie.EXPENSE, parent);
        when(categoryRepository.findByNameIgnoreCaseAndParentIsNull("Alimentation")).thenReturn(Optional.of(parent));
        when(categoryRepository.findByNameIgnoreCaseAndParent("Restaurant", parent)).thenReturn(Optional.of(child));

        Categorie result = service.findOrCreateByName("Alimentation:Restaurant");

        assertThat(result).isEqualTo(child);
        verify(categoryRepository, never()).save(any());
    }

    @Test
    void findOrCreateByName_formatParentEnfantAvecEspaces_retrouveLEnfantExistantAuLieuDeLeRecreer() {
        Categorie parent = categorie(1L, "Alimentation", TypeCategorie.EXPENSE, null);
        Categorie child = categorie(2L, "Restaurant", TypeCategorie.EXPENSE, parent);
        when(categoryRepository.findByNameIgnoreCaseAndParentIsNull("Alimentation")).thenReturn(Optional.of(parent));
        when(categoryRepository.findByNameIgnoreCaseAndParent("Restaurant", parent)).thenReturn(Optional.of(child));

        assertThat(service.findOrCreateByName("Alimentation: Restaurant")).isEqualTo(child);
        verify(categoryRepository, never()).save(any());
    }

    @Test
    void findOrCreateByName_enfantVide_renvoieLeParentSansCreerDeSousCategorieSansNom() {
        Categorie parent = categorie(1L, "Alimentation", TypeCategorie.EXPENSE, null);
        when(categoryRepository.findByNameIgnoreCaseAndParentIsNull("Alimentation")).thenReturn(Optional.of(parent));

        assertThat(service.findOrCreateByName("Alimentation:")).isEqualTo(parent);
        verify(categoryRepository, never()).save(any());
    }

    // --- unicite du nom parmi les soeurs ---

    @Test
    void create_nomDejaPrisParUneCategorieRacine_refuse() {
        when(categoryRepository.findByNameIgnoreCaseAndParentIsNull("loisirs"))
                .thenReturn(Optional.of(categorie(1L, "Loisirs", TypeCategorie.EXPENSE, null)));
        CategorieDTO payload = CategorieDTO.builder().name("loisirs").type(TypeCategorie.EXPENSE).build();

        assertThatThrownBy(() -> service.create(payload))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("existe déjà");
        verify(categoryRepository, never()).save(any());
    }

    @Test
    void update_conserverSonPropreNom_nEstPasUnDoublon() {
        Categorie existing = categorie(1L, "Loisirs", TypeCategorie.EXPENSE, null);
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(existing));
        when(categoryRepository.findByNameIgnoreCaseAndParentIsNull("Loisirs")).thenReturn(Optional.of(existing));
        CategorieDTO payload = CategorieDTO.builder().name("Loisirs").type(TypeCategorie.EXPENSE).icon("🎮").build();

        assertThat(service.update(1L, payload).getIcon()).isEqualTo("🎮");
    }

    @Test
    void merge_sousCategorieHomonymeDansLaCible_estFusionneeAuLieuDEtreDupliquee() {
        Categorie target = categorie(1L, "Courses", TypeCategorie.EXPENSE, null);
        Categorie source = categorie(2L, "Supermarché", TypeCategorie.EXPENSE, null);
        Categorie sourceChild = categorie(3L, "Bio", TypeCategorie.EXPENSE, source);
        Categorie targetChild = categorie(4L, "Bio", TypeCategorie.EXPENSE, target);
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(target));
        when(categoryRepository.findById(2L)).thenReturn(Optional.of(source));
        when(categoryRepository.findById(3L)).thenReturn(Optional.of(sourceChild));
        when(categoryRepository.findById(4L)).thenReturn(Optional.of(targetChild));
        when(categoryRepository.findByParent(source)).thenReturn(List.of(sourceChild));
        when(categoryRepository.findByNameIgnoreCaseAndParent("Bio", target)).thenReturn(Optional.of(targetChild));

        service.merge(List.of(2L), 1L);

        verify(transactionRepository).reassignCategory(sourceChild, targetChild);
        verify(categoryRepository).delete(sourceChild);
        verify(categoryRepository).delete(source);
        assertThat(sourceChild.getParent()).isEqualTo(source);
    }
}
