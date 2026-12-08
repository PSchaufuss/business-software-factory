<?php

namespace App\Support;

class InquiryQuestions
{
    public static function forAnswers(array $answers): array
    {
        $selected = $answers['capabilities'] ?? [];
        $types = $answers['solution_types'] ?? [];
        $questions = [
            'priority' => 'Hvad er vigtigst, at løsningen hjælper jer med først?',
        ];

        if (in_array($answers['starting_point'] ?? null, ['extend', 'replace'], true)) {
            $questions['existing_solution'] = 'Hvad bruger I i dag, og hvad skal bevares eller ændres?';
        }
        if (in_array('integrations', $selected, true)) {
            $questions['integrations'] = 'Hvilke eksisterende systemer skal løsningen forbindes med?';
        }
        if (in_array('ai', $selected, true)) {
            $questions['ai'] = 'Hvilken konkret opgave skal AI hjælpe brugerne med?';
        }
        if (in_array('payments', $selected, true)) {
            $questions['payments'] = 'Skal kunder betale enkeltvis, med abonnement eller begge dele?';
        }
        if (in_array('mobile_app', $types, true)) {
            $questions['mobile'] = 'Skal appen bruges på iPhone, Android eller begge dele?';
        }
        if (in_array('booking', $selected, true)) {
            $questions['booking'] = 'Hvad skal kunne bookes eller bestilles?';
        }
        if (in_array('notifications', $selected, true)) {
            $questions['notifications'] = 'Hvilke beskeder skal sendes automatisk, og til hvem?';
        }

        return array_slice($questions, 0, 5, true);
    }
}
