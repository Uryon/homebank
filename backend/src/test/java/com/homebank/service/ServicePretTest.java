package com.homebank.service;

import com.homebank.dto.LigneAmortissementDTO;
import com.homebank.dto.PretDTO;
import com.homebank.mapper.MappeurPret;
import com.homebank.model.Pret;
import com.homebank.repository.DepotPret;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Verifie ServicePret : validation et normalisation des prets saisis,
 * creation, modification et suppression. Les calculs d'echeancier sont
 * couverts par CalculEcheancierTest.
 */
@ExtendWith(MockitoExtension.class)
class ServicePretTest {

    @Mock
    private DepotPret loanRepository;

    private ServicePret service;

    @BeforeEach
    void setUp() {
        service = new ServicePret(loanRepository, new MappeurPret());
    }

    private static Pret pret(String principal, String annualRate, int termMonths,
                              LocalDate startDate, String monthlyPayment) {
        Pret p = new Pret();
        p.setPrincipal(new BigDecimal(principal));
        p.setAnnualRate(new BigDecimal(annualRate));
        p.setTermMonths(termMonths);
        p.setStartDate(startDate);
        p.setMonthlyPayment(new BigDecimal(monthlyPayment));
        return p;
    }

    @Test
    void findById_leveNoSuchElementExceptionSiLePretEstIntrouvable() {
        when(loanRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.findById(99L)).isInstanceOf(NoSuchElementException.class);
    }

    @Test
    void create_reprendTousLesChampsDuPayload() {
        PretDTO payload = PretDTO.builder()
                .name("Pret immobilier")
                .principal(new BigDecimal("200000.00"))
                .annualRate(new BigDecimal("3.250"))
                .termMonths(240)
                .startDate(LocalDate.of(2024, 1, 1))
                .monthlyPayment(new BigDecimal("1150.00"))
                .monthlyInsurance(new BigDecimal("25.00"))
                .notes("Residence principale")
                .build();
        when(loanRepository.save(any(Pret.class))).thenAnswer(inv -> inv.getArgument(0));

        PretDTO result = service.create(payload);

        assertThat(result.getName()).isEqualTo("Pret immobilier");
        assertThat(result.getPrincipal()).isEqualByComparingTo("200000.00");
        assertThat(result.getAnnualRate()).isEqualByComparingTo("3.250");
        assertThat(result.getTermMonths()).isEqualTo(240);
        assertThat(result.getMonthlyInsurance()).isEqualByComparingTo("25.00");
    }

    // --- validation cote service ---

    private static PretDTO.PretDTOBuilder validPayload() {
        return PretDTO.builder()
                .name("Pret immobilier")
                .principal(new BigDecimal("200000.00"))
                .annualRate(new BigDecimal("3.250"))
                .termMonths(240)
                .startDate(LocalDate.of(2024, 1, 1))
                .monthlyPayment(new BigDecimal("1150.00"));
    }

    @Test
    void create_enregistreLesValeursTellesQueLaBaseLesConserve() {
        when(loanRepository.save(any(Pret.class))).thenAnswer(inv -> inv.getArgument(0));

        PretDTO saved = service.create(validPayload()
                .name("  Pret immobilier  ")
                .principal(new BigDecimal("200000.005"))
                .annualRate(new BigDecimal("3.2504"))
                .monthlyPayment(new BigDecimal("1150.555"))
                .monthlyInsurance(new BigDecimal("12.345"))
                .build());

        assertThat(saved.getName()).isEqualTo("Pret immobilier");
        assertThat(saved.getPrincipal()).isEqualByComparingTo("200000.01");
        assertThat(saved.getAnnualRate()).isEqualByComparingTo("3.250");
        assertThat(saved.getMonthlyPayment()).isEqualByComparingTo("1150.56");
        assertThat(saved.getMonthlyInsurance()).isEqualByComparingTo("12.35");
    }

    @Test
    void create_refuseUnCapitalArrondiAZero() {
        PretDTO payload = validPayload().principal(new BigDecimal("0.001")).build();

        assertThatThrownBy(() -> service.create(payload)).isInstanceOf(IllegalArgumentException.class);
        verify(loanRepository, never()).save(any());
    }

    @Test
    void create_expliqueLesValeursHorsLimites() {
        PretDTO tauxExcessif = validPayload().annualRate(new BigDecimal("1E999999")).build();
        PretDTO capitalExcessif = validPayload().principal(new BigDecimal("1E30")).build();
        PretDTO mensualiteExcessive = validPayload().monthlyPayment(new BigDecimal("1E30")).build();

        assertThatThrownBy(() -> service.create(tauxExcessif))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("taux annuel");
        assertThatThrownBy(() -> service.create(capitalExcessif))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("capital");
        assertThatThrownBy(() -> service.create(mensualiteExcessive))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("mensualité");
    }

    @Test
    void create_leveIllegalArgumentException_siPrincipalNulOuNegatifOuNul() {
        PretDTO payload = validPayload().principal(new BigDecimal("-100.00")).build();

        assertThatThrownBy(() -> service.create(payload)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void create_leveIllegalArgumentException_siMensualiteNulleOuNegative() {
        PretDTO payload = validPayload().monthlyPayment(BigDecimal.ZERO).build();

        assertThatThrownBy(() -> service.create(payload)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void create_leveIllegalArgumentException_siLaDureeEstNulleOuNegative() {
        PretDTO payload = validPayload().termMonths(0).build();

        assertThatThrownBy(() -> service.create(payload)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void create_leveIllegalArgumentException_siLaDureeDepasseCinquanteAns() {
        PretDTO payload = validPayload().termMonths(ServicePret.MAX_TERM_MONTHS + 1).build();

        assertThatThrownBy(() -> service.create(payload))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("50 ans");
    }

    @Test
    void create_leveIllegalArgumentException_siLaMensualiteNeCouvrePasLesInteretsDuPremierMois() {
        // 200000.00 a 3.25%/an -> interets du 1er mois ~= 541.67 : une mensualite
        // de 500.00 ne rembourserait jamais le capital (amortissement negatif).
        PretDTO payload = validPayload().monthlyPayment(new BigDecimal("500.00")).build();

        assertThatThrownBy(() -> service.create(payload)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void update_nRelevePasLaCouvertureDesInteretsSiCapitalTauxEtMensualiteNeChangentPas() {
        // Pret deja en base avec une mensualite qui ne couvrirait plus les interets
        // du 1er mois au regard de la regle ajoutee apres coup : une modification d'un
        // champ sans rapport (nom) ne doit pas etre bloquee par cette regle retroactive.
        Pret existing = pret("200000.00", "3.250", 240, LocalDate.of(2024, 1, 1), "500.00");
        existing.setName("Ancien nom");
        when(loanRepository.findById(1L)).thenReturn(Optional.of(existing));
        when(loanRepository.save(any(Pret.class))).thenAnswer(inv -> inv.getArgument(0));

        PretDTO payload = validPayload()
                .name("Nouveau nom")
                .monthlyPayment(new BigDecimal("500.00"))
                .build();

        PretDTO result = service.update(1L, payload);

        assertThat(result.getName()).isEqualTo("Nouveau nom");
    }

    @Test
    void update_leveIllegalArgumentException_siLaMensualiteEstAbaisseeSousLesInteretsDuPremierMois() {
        // Ici la mensualite change reellement (1150.00 -> 500.00) : la regle doit
        // continuer a s'appliquer, contrairement au cas "grandfathered" ci-dessus.
        Pret existing = pret("200000.00", "3.250", 240, LocalDate.of(2024, 1, 1), "1150.00");
        when(loanRepository.findById(1L)).thenReturn(Optional.of(existing));

        PretDTO payload = validPayload().monthlyPayment(new BigDecimal("500.00")).build();

        assertThatThrownBy(() -> service.update(1L, payload)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void create_leveIllegalArgumentException_siLaMensualiteEstTropFaiblePourLaDuree() {
        // 200000.00 a 3.25% sur 240 mois demande ~1134.40/mois : 600.00 couvre
        // les interets du 1er mois mais laisserait une enorme derniere echeance.
        PretDTO payload = validPayload().monthlyPayment(new BigDecimal("600.00")).build();

        assertThatThrownBy(() -> service.create(payload))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Mensualité nécessaire : 1 134,");
    }

    @Test
    void create_leveIllegalArgumentException_siAssuranceNegative() {
        PretDTO payload = validPayload().monthlyInsurance(new BigDecimal("-5.00")).build();

        assertThatThrownBy(() -> service.create(payload)).isInstanceOf(IllegalArgumentException.class);
    }

    /** Prêt à taux zéro (PTZ) : accepté, sans intérêts, remboursé pile en fin de durée. */
    @Test
    void create_pretATauxZero_accepteEtEcheancierSansInterets() {
        when(loanRepository.save(any(Pret.class))).thenAnswer(inv -> inv.getArgument(0));
        PretDTO payload = validPayload()
                .name("PTZ")
                .principal(new BigDecimal("12000.00"))
                .annualRate(BigDecimal.ZERO)
                .termMonths(120)
                .monthlyPayment(new BigDecimal("100.00"))
                .build();

        PretDTO saved = service.create(payload);
        ArgumentCaptor<Pret> enregistre = ArgumentCaptor.forClass(Pret.class);
        verify(loanRepository).save(enregistre.capture());
        List<LigneAmortissementDTO> schedule = CalculEcheancier.computeSchedule(enregistre.getValue());

        assertThat(saved.getAnnualRate()).isEqualByComparingTo("0");
        assertThat(saved.getTotalInterest()).isEqualByComparingTo("0");
        assertThat(schedule).hasSize(120);
        assertThat(CalculEcheancier.totalInterest(schedule)).isEqualByComparingTo("0");
        assertThat(schedule.get(119).getRemainingBalance()).isEqualByComparingTo("0");
        assertThat(schedule).allSatisfy(row -> assertThat(row.getPayment()).isEqualByComparingTo("100.00"));
    }

    @Test
    void create_exigeUnNomUnTauxPositifEtUneDateDeDepart() {
        PretDTO sansNom = validPayload().name("   ").build();
        PretDTO tauxNegatif = validPayload().annualRate(new BigDecimal("-1.5")).build();
        PretDTO sansDate = validPayload().startDate(null).build();
        PretDTO sansTaux = validPayload().annualRate(null).build();
        assertThatThrownBy(() -> service.create(sansTaux))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Le taux annuel est obligatoire (0 pour un prêt sans intérêts).");
        assertThatThrownBy(() -> service.create(sansNom))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Le nom du prêt est obligatoire.");
        assertThatThrownBy(() -> service.create(tauxNegatif))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Le taux annuel ne peut pas être négatif.");
        assertThatThrownBy(() -> service.create(sansDate))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("La date de première mensualité est obligatoire.");
        verify(loanRepository, never()).save(any());
    }

    @Test
    void annuityPayment_calculeLaMensualiteConstante() {
        assertThat(ServicePret.annuityPayment(new BigDecimal("1000.00"), BigDecimal.ZERO, 4))
                .isEqualByComparingTo("250.00");
        // 10000 a 12%/an (1%/mois) sur 12 mois : mensualite de reference 888.49
        assertThat(ServicePret.annuityPayment(new BigDecimal("10000.00"), new BigDecimal("0.01"), 12))
                .isEqualByComparingTo("888.49");
    }

    @Test
    void delete_pretExistant_estSupprime() {
        Pret loan = new Pret();
        when(loanRepository.findById(1L)).thenReturn(Optional.of(loan));

        service.delete(1L);

        verify(loanRepository).delete(loan);
    }

    @Test
    void delete_pretInexistant_renvoieIntrouvableAuLieuDeReussirEnSilence() {
        when(loanRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.delete(99L)).isInstanceOf(NoSuchElementException.class);
        verify(loanRepository, never()).delete(any(Pret.class));
    }
}
