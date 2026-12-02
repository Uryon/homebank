package com.homebank.dto;

import java.util.List;

/**
 * Transactions du compte validees par un rapprochement (voir
 * ServiceRapprochement#validatePendingUpTo) : leurs ids permettent de
 * l'annuler. L'autre cote d'un virement, qui suit toujours le meme statut,
 * n'y figure pas.
 */
public record ValidationRapprochementDTO(int validatedCount, List<Long> validatedIds) {
}
