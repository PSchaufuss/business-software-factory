<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreInquiryRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'business_name' => ['required', 'string', 'min:2', 'max:160'],
            'contact_name' => ['required', 'string', 'min:2', 'max:120'],
            'email' => ['required', 'email', 'max:254'],
            'phone' => ['required', 'string', 'max:25', function ($attribute, $value, $fail) {
                $digits = preg_replace('/\D/', '', $value);
                if (! preg_match('/^\+?[0-9() .-]+$/', $value) || strlen($digits) < 7 || strlen($digits) > 15) {
                    $fail('Enter a valid phone number with 7 to 15 digits.');
                }
            }],
            'cvr' => ['nullable', 'regex:/^[0-9]{8}$/'],
            'description' => ['required', 'string', 'min:30', 'max:5000'],
            'solution_types' => ['required', 'array', 'min:1', 'max:4', $this->exclusiveNotSure()],
            'solution_types.*' => ['required', 'string', 'distinct', Rule::in(array_keys(config('inquiry.solution_types')))],
            'intended_users' => ['required', 'array', 'min:1', 'max:4', $this->exclusiveNotSure()],
            'intended_users.*' => ['required', 'string', 'distinct', Rule::in(array_keys(config('inquiry.intended_users')))],
            'capabilities' => ['required', 'array', 'min:1', 'max:9', $this->exclusiveNotSure()],
            'capabilities.*' => ['required', 'string', 'distinct', Rule::in(array_keys(config('inquiry.capabilities')))],
            'starting_point' => ['required', Rule::in(array_keys(config('inquiry.starting_points')))],
            'hosting' => ['required', Rule::in(array_keys(config('inquiry.hosting')))],
            'maintenance' => ['required', Rule::in(array_keys(config('inquiry.maintenance')))],
        ];
    }

    private function exclusiveNotSure(): \Closure
    {
        return function ($attribute, $value, $fail) {
            if (is_array($value) && count($value) > 1 && in_array('not_sure', $value, true)) {
                $fail('Choose either a specific option or "not sure yet".');
            }
        };
    }
}
