<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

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
        ];
    }
}
