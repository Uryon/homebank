package com.homebank.service;

import com.homebank.dto.LigneAmortissementDTO;
import com.homebank.model.Pret;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;

/**
 * Calculs d'un pret a partir de ses seuls parametres (capital, taux,
 * mensualite, duree, date de depart) : echeancier d'amortissement et
 * indicateurs qui s'en deduisent. Sans etat ni acces a la base : partages par
 * ServicePret (validation de la mensualite) et MappeurPret (indicateurs du DTO).
 */
public final class CalculEcheancier {

    /** Montants au centime. */
    static final int SCALE = 2;
    /** Precision du taux mensuel (taux annuel / 1200) avant arrondi des interets. */
    static final int RATE_DIVISION_SCALE = 10;

    private CalculEcheancier() {
    }

    /**
     * Calcule l'echeancier complet d'un pret, mois par mois, a partir de ses
     * parametres (capital, taux annuel, mensualite, date de depart). Chaque
     * mois : interets = capital restant du * taux mensuel, capital rembourse
     * = mensualite - interets, nouveau capital restant du = ancien - capital
     * rembourse. La derniere echeance est ajustee pour tomber pile a zero
     * (evite les ecarts d'arrondi cumules sur 15-25 ans).
     */
    public static List<LigneAmortissementDTO> computeSchedule(Pret loan) {
        List<LigneAmortissementDTO> rows = new ArrayList<>();
        BigDecimal monthlyRate = loan.getAnnualRate()
                .divide(BigDecimal.valueOf(1200), RATE_DIVISION_SCALE, RoundingMode.HALF_UP);

        BigDecimal remaining = loan.getPrincipal();
        LocalDate today = LocalDate.now(ZoneId.systemDefault());

        for (int i = 1; i <= loan.getTermMonths() && remaining.compareTo(BigDecimal.ZERO) > 0; i++) {
            LocalDate dueDate = loan.getStartDate().plusMonths(i - 1L);
            BigDecimal interest = remaining.multiply(monthlyRate).setScale(SCALE, RoundingMode.HALF_UP);

            BigDecimal payment = loan.getMonthlyPayment();
            BigDecimal principalPaid = payment.subtract(interest);

            // Mensualite qui depasserait le capital restant, ou derniere
            // echeance prevue (une mensualite saisie arrondie, ex : 499 au lieu
            // de 499,43, laissait sinon un capital restant du a la fin du
            // pret) : on solde exactement.
            boolean lastScheduledMonth = i == loan.getTermMonths();
            if (lastScheduledMonth || principalPaid.compareTo(remaining) >= 0) {
                principalPaid = remaining;
                payment = principalPaid.add(interest);
            }

            remaining = remaining.subtract(principalPaid);

            rows.add(LigneAmortissementDTO.builder()
                    .month(i)
                    .date(dueDate)
                    .payment(payment)
                    .interest(interest)
                    .principal(principalPaid)
                    .remainingBalance(remaining)
                    .paid(!dueDate.isAfter(today))
                    .build());
        }

        return rows;
    }

    public static BigDecimal currentRemainingBalance(Pret loan, List<LigneAmortissementDTO> schedule) {
        return schedule.stream()
                .filter(LigneAmortissementDTO::isPaid)
                .reduce((a, b) -> b)
                .map(LigneAmortissementDTO::getRemainingBalance)
                .orElse(loan.getPrincipal());
    }

    public static BigDecimal totalInterest(List<LigneAmortissementDTO> schedule) {
        return schedule.stream()
                .map(LigneAmortissementDTO::getInterest)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    public static LocalDate payoffDate(List<LigneAmortissementDTO> schedule) {
        if (schedule.isEmpty()) return null;
        return schedule.getLast().getDate();
    }
}
