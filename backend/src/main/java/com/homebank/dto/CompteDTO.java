package com.homebank.dto;

import com.homebank.utils.TypeCompte;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;

@Getter
@Setter
@Builder
@NoArgsConstructor
// Constructeur reserve a @Builder : prive, Jackson 3 deserialise par le constructeur
// vide et les setters (un champ absent garde sa valeur par defaut au lieu de null).
@AllArgsConstructor(access = AccessLevel.PRIVATE)
public class CompteDTO {

    private Long id;
    private String name;
    private TypeCompte type;
    private BigDecimal initialBalance;
    private String currency;
    private String notes;
    private boolean archived;
}