<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StartInquiryRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $rules = [
            'description' => ['required', 'string', 'min:30', 'max:5000'],
        ];

        foreach (['solution_types', 'intended_users', 'capabilities'] as $group) {
            $rules[$group] = ['required', 'array', 'min:1', 'max:'.count(config("inquiry.$group")), $this->exclusiveNotSure()];
            $rules[$group.'.*'] = ['required', 'string', 'distinct', Rule::in(array_keys(config("inquiry.$group")))];
            $rules[$group.'_other'] = [in_array('other', (array) $this->input($group), true) ? 'required' : 'prohibited', 'string', 'max:500'];
        }

        foreach (['starting_point' => 'starting_points', 'hosting' => 'hosting', 'maintenance' => 'maintenance'] as $field => $group) {
            $rules[$field] = ['required', Rule::in(array_keys(config("inquiry.$group")))];
            $rules[$field.'_other'] = [$this->input($field) === 'other' ? 'required' : 'prohibited', 'string', 'max:500'];
        }

        return $rules;
    }

    private function exclusiveNotSure(): \Closure
    {
        return function ($attribute, $value, $fail) {
            if (is_array($value) && count($value) > 1 && in_array('not_sure', $value, true)) {
                $fail('Vælg enten konkrete muligheder eller "Endnu ikke afklaret".');
            }
        };
    }
}
