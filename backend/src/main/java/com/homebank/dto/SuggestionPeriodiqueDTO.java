package com.homebank.dto;

import lombok.Builder;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * Groupe de transactions (meme tiers, montant proche) suggere comme
 * periodique par ServiceSuggestionPeriodique#findPeriodicSuggestions, pour l'onglet
 * "Périodiques" de la page Transactions.
 */
@Getter
@Setter
@Builder
public class SuggestionPeriodiqueDTO {

    private String payee;
    private int count;
    private BigDecimal averageAmount;
    private int averageIntervalDays;
    /** Date de la derniere occurrence de la serie. */
    private LocalDate lastDate;
    /**
     * Faux si la serie s'est arretee : au moins deux occurrences attendues
     * manquent depuis lastDate (voir ServiceSuggestionPeriodique#isOngoing).
     */
    private boolean ongoing;
    private List<TransactionDTO> transactions;
}
