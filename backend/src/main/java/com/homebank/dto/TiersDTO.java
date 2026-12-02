package com.homebank.dto;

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
public class TiersDTO {

    private Long id;
    private String name;
    private String pattern;
    private BigDecimal amount;
    private Long categoryId;
}
