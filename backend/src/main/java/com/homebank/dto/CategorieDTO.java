package com.homebank.dto;

import com.homebank.model.Categorie.TypeCategorie;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@Builder
@NoArgsConstructor
// Constructeur reserve a @Builder : prive, Jackson 3 deserialise par le constructeur
// vide et les setters (un champ absent garde sa valeur par defaut au lieu de null).
@AllArgsConstructor(access = AccessLevel.PRIVATE)
public class CategorieDTO {

    private Long id;
    private String name;
    private Long parentId;
    private TypeCategorie type;
    private boolean hidden;
    private boolean annualized;
    private String icon;
}