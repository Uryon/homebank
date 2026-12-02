package com.homebank.mapper;

import com.homebank.dto.LigneAmortissementDTO;
import com.homebank.dto.PretDTO;
import com.homebank.model.Pret;
import com.homebank.service.CalculEcheancier;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
public class MappeurPret {

    /** DTO simple (liste) : inclut les indicateurs calcules (capital restant du, fin, total interets). */
    public PretDTO toDTO(Pret loan) {
        return toDTO(loan, CalculEcheancier.computeSchedule(loan));
    }

    /** Idem, a partir d'un echeancier deja calcule (voir ServicePret#schedule). */
    public PretDTO toDTO(Pret loan, List<LigneAmortissementDTO> schedule) {
        return PretDTO.builder()
                .id(loan.getId())
                .name(loan.getName())
                .principal(loan.getPrincipal())
                .annualRate(loan.getAnnualRate())
                .termMonths(loan.getTermMonths())
                .startDate(loan.getStartDate())
                .monthlyPayment(loan.getMonthlyPayment())
                .monthlyInsurance(loan.getMonthlyInsurance())
                .notes(loan.getNotes())
                .currentRemainingBalance(CalculEcheancier.currentRemainingBalance(loan, schedule))
                .payoffDate(CalculEcheancier.payoffDate(schedule))
                .totalInterest(CalculEcheancier.totalInterest(schedule))
                .build();
    }
}
